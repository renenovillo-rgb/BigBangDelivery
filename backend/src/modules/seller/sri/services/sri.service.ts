import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { FacturaSriEntity, EstadoComprobanteSri } from '../entities/factura-sri.entity';
import { SriKeyGeneratorService } from './sri-key-generator.service';
import { SriXmlBuilderService } from './sri-xml-builder.service';
import { SriXmlSignerService } from './sri-xml-signer.service';
import { SriSoapClientService } from './sri-soap-client.service';
import { EmitirFacturaPruebaDto } from '../dto/emitir-factura-prueba.dto';
import { PerfilVendedorEntity } from '../../entities/perfil-vendedor.entity';
import { Pedido } from '../../../../entities/pedido.entity';
import { DetallePedido } from '../../../../entities/detalle-pedido.entity';
import { SriRidePdfService } from './sri-ride-pdf.service';

@Injectable()
export class SriService {
  constructor(
    @InjectRepository(FacturaSriEntity)
    private readonly facturaRepo: Repository<FacturaSriEntity>,
    @InjectRepository(PerfilVendedorEntity)
    private readonly perfilRepo: Repository<PerfilVendedorEntity>,
    private readonly keyGenerator: SriKeyGeneratorService,
    private readonly xmlBuilder: SriXmlBuilderService,
    private readonly xmlSigner: SriXmlSignerService,
    private readonly soapClient: SriSoapClientService,
    private readonly configService: ConfigService,
    private readonly ridePdf: SriRidePdfService,
  ) {}

  private async getVendedorAutenticado(usuarioId: string): Promise<PerfilVendedorEntity> {
    const perfil = await this.perfilRepo.findOne({ where: { usuarioId } });
    if (!perfil) {
      throw new NotFoundException('No se encontró un perfil de vendedor asociado a este usuario.');
    }
    return perfil;
  }

  private async obtenerSiguienteSecuencial(
  vendedorId: string | null,
  tipoComprobante: '01' | '04' = '01',
  manager?: EntityManager,
): Promise<string> {
  const repo = manager ? manager.getRepository(FacturaSriEntity) : this.facturaRepo;

  if (manager) {
    // Bloqueo lógico por (emisor, tipoComprobante) solo mientras dura la transacción
    const lockKey = `${vendedorId ?? 'PLATAFORMA'}:${tipoComprobante}`;
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
  }

  const ultimo = await repo.findOne({
    where: {
      vendedorId: vendedorId === null ? IsNull() : vendedorId,
      tipoComprobante,
    },
    order: { secuencial: 'DESC' },
  });
  const siguienteNumero = ultimo ? Number(ultimo.secuencial) + 1 : 1;
  return String(siguienteNumero).padStart(9, '0');
}

  async emitirFacturaPrueba(usuarioId: string, dto: EmitirFacturaPruebaDto, pedido?: string) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('La factura debe contener al menos un ítem.');
    }

    const vendedor = await this.getVendedorAutenticado(usuarioId);
    const fechaEmision = new Date();
    const ambiente: '1' | '2' =
      this.configService.get<string>('SRI_AMBIENTE') === '2' ? '2' : '1';
    const modoSimulacion =
      this.configService.get<string>('SRI_MODO_SIMULACION') !== 'false';

    const secuencial = await this.obtenerSiguienteSecuencial(vendedor.id);
    const estab = vendedor.establecimiento.padStart(3, '0');
    const ptoEmi = vendedor.puntoEmision.padStart(3, '0');
    const numeroFactura = `${estab}-${ptoEmi}-${secuencial}`;

    const claveAcceso = this.keyGenerator.generarClaveAcceso({
      fechaEmision,
      tipoComprobante: '01',
      rucEmisor: vendedor.identificacionFiscal,
      ambiente,
      establecimiento: estab,
      puntoEmision: ptoEmi,
      secuencial,
    });

    const resultadoXml = this.xmlBuilder.construirFacturaXml({
      vendedor,
      claveAcceso,
      secuencial,
      ambiente,
      fechaEmision,
      datosFactura: dto,
    });

    // Regla normativa SRI Ecuador: Consumidor Final (07) solo permitido hasta USD 50.00
    if (
      (dto.clienteTipoIdentificacion === '07' ||
        dto.clienteIdentificacion === '9999999999999') &&
      Number(resultadoXml.importeTotal) > 50
    ) {
      throw new BadRequestException(
        'Por normativa del SRI Ecuador, no se puede emitir una factura a Consumidor Final (9999999999999) cuando el total supera los $50.00. Solicite Cédula, RUC o Pasaporte del comprador.',
      );
    }

    // Flujo 1: Modo Simulación (sin archivo .p12)
    if (modoSimulacion) {
      const facturaSimulada = this.facturaRepo.create({
        vendedorId: vendedor.id,
        pedidoId: pedido ?? null,
        secuencial,
        numeroFactura,
        claveAcceso,
        ambiente,
        estadoSri: EstadoComprobanteSri.AUTORIZADA,
        clienteTipoIdentificacion: dto.clienteTipoIdentificacion,
        clienteIdentificacion: dto.clienteIdentificacion,
        clienteRazonSocial: dto.clienteRazonSocial,
        clienteEmail: dto.clienteEmail ?? null,
        subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
        subtotalIva15: resultadoXml.subtotalIva15,
        valorIva: resultadoXml.valorIva,
        importeTotal: resultadoXml.importeTotal,
        xmlGenerado: resultadoXml.xml,
        xmlAutorizado: resultadoXml.xml,
        fechaAutorizacion: new Date(),
        mensajesError: null,
      });

      const guardada = await this.facturaRepo.save(facturaSimulada);
      return this.formatearRespuestaFactura(
        guardada,
        true,
        'Factura generada y autorizada en MODO SIMULACIÓN local.',
      );
    }

    // Flujo 2: Firma real XAdES-BES + Envío SOAP a los Web Services del SRI
    const xmlFirmado = this.xmlSigner.firmarXmlXadesBes(resultadoXml.xml);

    const factura = this.facturaRepo.create({
      vendedorId: vendedor.id,
      pedidoId: pedido ?? null,
      secuencial,
      numeroFactura,
      claveAcceso,
      ambiente,
      estadoSri: EstadoComprobanteSri.FIRMADA,
      clienteTipoIdentificacion: dto.clienteTipoIdentificacion,
      clienteIdentificacion: dto.clienteIdentificacion,
      clienteRazonSocial: dto.clienteRazonSocial,
      clienteEmail: dto.clienteEmail ?? null,
      subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
      subtotalIva15: resultadoXml.subtotalIva15,
      valorIva: resultadoXml.valorIva,
      importeTotal: resultadoXml.importeTotal,
      xmlGenerado: xmlFirmado,
      xmlAutorizado: null,
      fechaAutorizacion: null,
      mensajesError: null,
    });

    let guardada = await this.facturaRepo.save(factura);

    // Paso A: Recepción en el SRI
    const respRecepcion = await this.soapClient.enviarComprobante(xmlFirmado, ambiente);

    if (respRecepcion.estado !== 'RECIBIDA') {
      guardada.estadoSri = EstadoComprobanteSri.DEVUELTA;
      guardada.mensajesError = respRecepcion.mensajes.join(' | ') || 'Comprobante devuelto por el SRI.';
      guardada = await this.facturaRepo.save(guardada);

      return this.formatearRespuestaFactura(
        guardada,
        false,
        `El SRI devolvió el comprobante: ${guardada.mensajesError}`,
      );
    }

    guardada.estadoSri = EstadoComprobanteSri.RECIBIDA;
    guardada = await this.facturaRepo.save(guardada);

    // Pausa breve para que el SRI procese el comprobante en cola offline
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Paso B: Autorización en el SRI
    const respAutorizacion = await this.soapClient.consultarAutorizacion(claveAcceso, ambiente);

    if (respAutorizacion.estado === 'AUTORIZADO') {
      guardada.estadoSri = EstadoComprobanteSri.AUTORIZADA;
      guardada.xmlAutorizado = respAutorizacion.comprobanteAutorizadoXml || xmlFirmado;
      guardada.fechaAutorizacion = respAutorizacion.fechaAutorizacion || new Date();
      guardada.mensajesError = null;
    } else if (respAutorizacion.estado === 'NO AUTORIZADO') {
      guardada.estadoSri = EstadoComprobanteSri.NO_AUTORIZADA;
      guardada.mensajesError =
        respAutorizacion.mensajes.join(' | ') || 'Comprobante no autorizado por el SRI.';
    } else {
      guardada.mensajesError =
        respAutorizacion.mensajes.join(' | ') || 'Comprobante recibido, pendiente de autorización.';
    }

    guardada = await this.facturaRepo.save(guardada);

    return this.formatearRespuestaFactura(
      guardada,
      false,
      guardada.estadoSri === EstadoComprobanteSri.AUTORIZADA
        ? '¡Factura firmada y AUTORIZADA por el SRI!'
        : `Estado SRI: ${guardada.estadoSri}. ${guardada.mensajesError ?? ''}`,
    );
  }

  private formatearRespuestaFactura(
    factura: FacturaSriEntity,
    modoSimulacion: boolean,
    mensaje: string,
  ) {
    return {
      modoSimulacion,
      mensaje,
      factura: {
        id: factura.id,
        pedidoId: factura.pedidoId,
        numeroFactura: factura.numeroFactura,
        claveAcceso: factura.claveAcceso,
        estadoSri: factura.estadoSri,
        subtotalSinImpuestos: factura.subtotalSinImpuestos,
        subtotalIva15: factura.subtotalIva15,
        valorIva: factura.valorIva,
        importeTotal: factura.importeTotal,
        fechaEmision: factura.fechaEmision,
        fechaAutorizacion: factura.fechaAutorizacion,
        mensajesError: factura.mensajesError,
      },
    };
  }

  private detectarTipoIdentificacion(identificacion: string): '04' | '05' | '06' | '07' {
    const id = (identificacion ?? '').trim();
    if (id === '9999999999999') return '07';
    if (/^\d{13}$/.test(id)) return '04';
    if (/^\d{10}$/.test(id)) return '05';
    return '06'; // Pasaporte / otro
  }

  private construirItemsDesdePedido(pedido: Pedido, detalles: DetallePedido[]) {
  const items = detalles.map((d) => ({
    codigoPrincipal: d.productoId ?? d.id,
    descripcion: d.nombreProducto,
    cantidad: Number(d.cantidad),
    precioUnitario: Number(d.precioUnitario),
    descuento: Number(d.descuento ?? 0),
    tarifaIva: (Number(d.tarifaIva) === 15 ? 15 : 0) as 0 | 15,
  }));

  const costoEnvio = Number(pedido.costoEnvio ?? 0);
  if (costoEnvio > 0) {
    items.push({
      codigoPrincipal: 'ENVIO',
      descripcion: 'Costo de envío / entrega a domicilio',
      cantidad: 1,
      precioUnitario: costoEnvio,
      descuento: 0,
      tarifaIva: 0 as 0 | 15,
    });
  }
  return items;
}

  async listarFacturas(usuarioId: string) {
    const vendedor = await this.getVendedorAutenticado(usuarioId);
    return this.facturaRepo.find({
      where: { vendedorId: vendedor.id },
      select: {
        id: true,
        pedidoId: true,
        tipoComprobante: true,
        facturaModificadaId: true,
        mensajesError: true,
        numeroFactura: true,
        claveAcceso: true,
        estadoSri: true,
        clienteRazonSocial: true,
        clienteIdentificacion: true,
        importeTotal: true,
        fechaEmision: true,
        fechaAutorizacion: true,
      },
      order: { fechaEmision: 'DESC' },
    });
  }

  async obtenerXmlFactura(usuarioId: string, facturaId: string) {
    const vendedor = await this.getVendedorAutenticado(usuarioId);
    const factura = await this.facturaRepo.findOne({ where: { id: facturaId } });

    if (!factura) {
      throw new NotFoundException('La factura solicitada no existe.');
    }
    if (factura.vendedorId !== vendedor.id) {
      throw new ForbiddenException('No tienes permisos para acceder a este comprobante.');
    }

    return {
      id: factura.id,
      numeroFactura: factura.numeroFactura,
      claveAcceso: factura.claveAcceso,
      estadoSri: factura.estadoSri,
      xml: factura.xmlAutorizado || factura.xmlGenerado,
    };
  }

  async generarRideFactura(
    usuarioId: string,
    facturaId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const vendedor = await this.getVendedorAutenticado(usuarioId);
    const factura = await this.facturaRepo.findOne({
      where: { id: facturaId },
      relations: { vendedor: true },
    });

    if (!factura) {
      throw new NotFoundException('La factura solicitada no existe.');
    }
    if (factura.vendedorId !== vendedor.id) {
      throw new ForbiddenException('No tienes permisos para acceder a este comprobante.');
    }

    const prefijo = factura.tipoComprobante === '04' ? 'NC' : 'FAC';
    const buffer = await this.ridePdf.generarRidePdf(factura);
    return {
      buffer,
      filename: `RIDE-${prefijo}-${factura.numeroFactura}.pdf`,
    };
  }

  /**
   * Uso interno (admin o vendedor cuya propiedad sobre la liquidación ya fue validada).
   * NO exponer directamente sin validar permisos en el controlador/servicio llamante.
   */
  async generarRideFacturaInterno(
    facturaId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const factura = await this.facturaRepo.findOne({
      where: { id: facturaId },
      relations: { vendedor: true },
    });

    if (!factura) {
      throw new NotFoundException('La factura solicitada no existe.');
    }

    const prefijo = factura.tipoComprobante === '04' ? 'NC' : 'FAC';
    const buffer = await this.ridePdf.generarRidePdf(factura);
    return {
      buffer,
      filename: `RIDE-${prefijo}-${factura.numeroFactura}.pdf`,
    };
  }

  /**
   * Emite la factura electrónica SRI automáticamente a partir de un pedido aceptado.
   * Es idempotente: si ya existe una factura asociada a `pedido.id`, no vuelve a emitirla.
   */
  async emitirDesdePedido(
    usuarioId: string,
    pedido: Pedido,
    detalles: DetallePedido[],
  ) {
    const existente = await this.facturaRepo.findOne({
      where: {
        pedidoId: pedido.id,
        vendedorId: Not(IsNull()),
        tipoComprobante: '01',
      },
    });
    if (existente) {
      return this.formatearRespuestaFactura(
        existente,
        this.configService.get<string>('SRI_MODO_SIMULACION') !== 'false',
        'El pedido ya tiene una factura SRI asociada.',
      );
    }

    const dto: EmitirFacturaPruebaDto = {
      clienteTipoIdentificacion: this.detectarTipoIdentificacion(pedido.identificacionCliente),
      clienteIdentificacion: pedido.identificacionCliente,
      clienteRazonSocial: pedido.nombreCliente,
      clienteEmail: pedido.emailCliente ?? undefined,
      formaPago: pedido.medioPago === 'transferencia' ? '20' : '01',
      items: this.construirItemsDesdePedido(pedido, detalles),
    };

    return this.emitirFacturaPrueba(usuarioId, dto, pedido.id);
  }

  async emitirNotaCreditoDesdePedido(
    pedido: Pedido,
    motivo: string,
    detalles?: DetallePedido[],
  ) {
    // 1. Buscar la factura original autorizada de este pedido emitida por el comercio.
    // Filtramos vendedorId: Not(IsNull()) para evitar colisión con facturas de comisión
    // emitidas por la plataforma (donde vendedorId es null).
    // Nota: Si existiera alguna factura de venta antigua registrada sin vendedorId,
    // este filtro evita tomar o anular por error una factura de comisión.
    const original = await this.facturaRepo.findOne({
      where: {
        pedidoId: pedido.id,
        vendedorId: Not(IsNull()),
        tipoComprobante: '01',
        estadoSri: EstadoComprobanteSri.AUTORIZADA,
      },
      relations: { vendedor: true },
    });

    // Si el pedido no tenía factura emitida (ej. COMERCIO o estaba en PENDIENTE), no hace nada
    if (!original) return null;

    // 2. Idempotencia: si ya existe una Nota de Crédito para esta factura, no duplicar
    const ncExistente = await this.facturaRepo.findOne({
      where: {
        tipoComprobante: '04',
        facturaModificadaId: original.id,
      },
    });
    if (ncExistente) {
      return this.formatearRespuestaFactura(
        ncExistente,
        this.configService.get<string>('SRI_MODO_SIMULACION') !== 'false',
        'El pedido ya tiene una Nota de Crédito registrada.',
      );
    }

    const vendedor = original.vendedor ?? this.obtenerEmisorPlataforma();
    const fechaEmision = new Date();
    const ambiente: '1' | '2' =
      this.configService.get<string>('SRI_AMBIENTE') === '2' ? '2' : '1';
    const modoSimulacion =
      this.configService.get<string>('SRI_MODO_SIMULACION') !== 'false';

    const secuencial = await this.obtenerSiguienteSecuencial(original.vendedorId, '04');
    const estab = vendedor.establecimiento.padStart(3, '0');
    const ptoEmi = vendedor.puntoEmision.padStart(3, '0');
    const numeroNotaCredito = `${estab}-${ptoEmi}-${secuencial}`;

    const claveAcceso = this.keyGenerator.generarClaveAcceso({
      fechaEmision,
      tipoComprobante: '04',
      rucEmisor: vendedor.identificacionFiscal,
      ambiente,
      establecimiento: estab,
      puntoEmision: ptoEmi,
      secuencial,
    });

    // Si no llegan los detalles, usamos un ítem resumen con los valores de la factura original
    const items =
      detalles && detalles.length > 0
        ? this.construirItemsDesdePedido(pedido, detalles)
        : [
            {
              codigoPrincipal: `ANUL-${original.secuencial}`,
              descripcion: `Anulación total factura ${original.numeroFactura}`,
              cantidad: 1,
              precioUnitario: Number(original.subtotalSinImpuestos),
              tarifaIva: Number(original.subtotalIva15) > 0 ? 15 : 0,
            },
          ];

    const resultadoXml = this.xmlBuilder.construirNotaCreditoXml({
      vendedor,
      claveAcceso,
      secuencial,
      ambiente,
      fechaEmision,
      facturaOriginal: {
        numeroFactura: original.numeroFactura,
        fechaEmision: original.fechaEmision,
        clienteTipoIdentificacion: original.clienteTipoIdentificacion,
        clienteIdentificacion: original.clienteIdentificacion,
        clienteRazonSocial: original.clienteRazonSocial,
        clienteEmail: original.clienteEmail,
      },
      motivo,
      items,
    });

    // Flujo 1: Modo Simulación (sin archivo .p12)
    if (modoSimulacion) {
      const notaCreditoSimulada = this.facturaRepo.create({
        vendedorId: original.vendedorId,
        pedidoId: pedido.id,
        tipoComprobante: '04',
        facturaModificadaId: original.id,
        secuencial,
        numeroFactura: numeroNotaCredito,
        claveAcceso,
        ambiente,
        estadoSri: EstadoComprobanteSri.AUTORIZADA,
        clienteTipoIdentificacion: original.clienteTipoIdentificacion,
        clienteIdentificacion: original.clienteIdentificacion,
        clienteRazonSocial: original.clienteRazonSocial,
        clienteEmail: original.clienteEmail,
        subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
        subtotalIva15: resultadoXml.subtotalIva15,
        valorIva: resultadoXml.valorIva,
        importeTotal: resultadoXml.importeTotal,
        xmlGenerado: resultadoXml.xml,
        xmlAutorizado: resultadoXml.xml,
        fechaAutorizacion: new Date(),
        mensajesError: motivo,
      });

      const ncGuardada = await this.facturaRepo.save(notaCreditoSimulada);

      original.estadoSri = EstadoComprobanteSri.ANULADA;
      original.mensajesError = `Anulada por Nota de Crédito ${numeroNotaCredito}. Motivo: ${motivo}`;
      await this.facturaRepo.save(original);

      return this.formatearRespuestaFactura(
        ncGuardada,
        true,
        `Nota de Crédito ${numeroNotaCredito} generada en modo simulación.`,
      );
    }

    // Flujo 2: Firma real XAdES-BES + Envío SOAP al SRI
    const xmlFirmado = this.xmlSigner.firmarXmlXadesBes(resultadoXml.xml);

    const notaCredito = this.facturaRepo.create({
      vendedorId: original.vendedorId,
      pedidoId: pedido.id,
      tipoComprobante: '04',
      facturaModificadaId: original.id,
      secuencial,
      numeroFactura: numeroNotaCredito,
      claveAcceso,
      ambiente,
      estadoSri: EstadoComprobanteSri.FIRMADA,
      clienteTipoIdentificacion: original.clienteTipoIdentificacion,
      clienteIdentificacion: original.clienteIdentificacion,
      clienteRazonSocial: original.clienteRazonSocial,
      clienteEmail: original.clienteEmail,
      subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
      subtotalIva15: resultadoXml.subtotalIva15,
      valorIva: resultadoXml.valorIva,
      importeTotal: resultadoXml.importeTotal,
      xmlGenerado: xmlFirmado,
      xmlAutorizado: null,
      fechaAutorizacion: null,
      mensajesError: motivo,
    });

    let ncGuardada = await this.facturaRepo.save(notaCredito);

    // Paso A: Recepción en el SRI
    const respRecepcion = await this.soapClient.enviarComprobante(xmlFirmado, ambiente);

    if (respRecepcion.estado !== 'RECIBIDA') {
      ncGuardada.estadoSri = EstadoComprobanteSri.DEVUELTA;
      ncGuardada.mensajesError =
        respRecepcion.mensajes.join(' | ') || 'Nota de Crédito devuelta por el SRI.';
      ncGuardada = await this.facturaRepo.save(ncGuardada);

      return this.formatearRespuestaFactura(
        ncGuardada,
        false,
        `El SRI devolvió la Nota de Crédito: ${ncGuardada.mensajesError}`,
      );
    }

    ncGuardada.estadoSri = EstadoComprobanteSri.RECIBIDA;
    ncGuardada = await this.facturaRepo.save(ncGuardada);

    // Pausa breve para que el SRI procese el comprobante en cola offline
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Paso B: Autorización en el SRI
    const respAutorizacion = await this.soapClient.consultarAutorizacion(claveAcceso, ambiente);

    if (respAutorizacion.estado === 'AUTORIZADO') {
      ncGuardada.estadoSri = EstadoComprobanteSri.AUTORIZADA;
      ncGuardada.xmlAutorizado = respAutorizacion.comprobanteAutorizadoXml || xmlFirmado;
      ncGuardada.fechaAutorizacion = respAutorizacion.fechaAutorizacion || new Date();
      ncGuardada.mensajesError = motivo;

      // Solo se anula la factura original cuando el SRI autoriza la Nota de Crédito
      original.estadoSri = EstadoComprobanteSri.ANULADA;
      original.mensajesError = `Anulada por Nota de Crédito ${numeroNotaCredito}. Motivo: ${motivo}`;
      await this.facturaRepo.save(original);
    } else if (respAutorizacion.estado === 'NO AUTORIZADO') {
      ncGuardada.estadoSri = EstadoComprobanteSri.NO_AUTORIZADA;
      ncGuardada.mensajesError =
        respAutorizacion.mensajes.join(' | ') || 'Nota de Crédito no autorizada por el SRI.';
    } else {
      ncGuardada.mensajesError =
        respAutorizacion.mensajes.join(' | ') || 'Nota de Crédito recibida, pendiente de autorización.';
    }

    ncGuardada = await this.facturaRepo.save(ncGuardada);

    return this.formatearRespuestaFactura(
      ncGuardada,
      false,
      ncGuardada.estadoSri === EstadoComprobanteSri.AUTORIZADA
        ? `Nota de Crédito ${numeroNotaCredito} firmada y AUTORIZADA por el SRI.`
        : `Estado SRI Nota de Crédito: ${ncGuardada.estadoSri}. ${ncGuardada.mensajesError ?? ''}`,
    );
  }

  private obtenerEmisorPlataforma(): PerfilVendedorEntity {
  const ruc = this.configService.get<string>('SRI_RUC')?.trim();
  const razonSocial =
    this.configService.get<string>('SRI_RAZON_SOCIAL')?.trim() ||
    'Fundación Horizonte Sostenible';
  const nombreComercial =
    this.configService.get<string>('SRI_NOMBRE_COMERCIAL')?.trim() || 'BigBan';
  const direccion =
    this.configService.get<string>('SRI_DIRECCION')?.trim() || 'Cuenca, Ecuador';
  const estab = (this.configService.get<string>('SRI_ESTABLECIMIENTO') || '001').padStart(3, '0');
  const ptoEmi = (this.configService.get<string>('SRI_PUNTO_EMISION') || '001').padStart(3, '0');

  if (!ruc) {
    throw new BadRequestException('Falta configurar SRI_RUC en el archivo .env del backend.');
  }

  return {
    id: this.configService.get<string>('SRI_PLATAFORMA_VENDEDOR_ID') || '00000000-0000-0000-0000-000000000000',
    identificacionFiscal: ruc,
    razonSocial,
    nombreComercial,
    direccionNegocio: direccion,
    establecimiento: estab,
    puntoEmision: ptoEmi,
    obligadoContabilidad:
      this.configService.get<string>('SRI_OBLIGADO_CONTABILIDAD') === 'SI',
  } as unknown as PerfilVendedorEntity;
}

async emitirFacturaComision(params: {
  clienteRuc: string;
  clienteRazonSocial: string;
  clienteEmail?: string | null;
  numeroPedido: string;
  numeroFacturaPlataforma: string;
  montoComision: number;
  tarifaIva?: 0 | 15;
  pedidoId?: string | null;
}) {

  if (params.pedidoId) {
    const existente = await this.facturaRepo.findOne({
      where: {
        pedidoId: params.pedidoId,
        vendedorId: IsNull(),
        tipoComprobante: '01',
      },
      });
    if (existente) {
      return this.formatearRespuestaFactura(
        existente,
        this.configService.get<string>('SRI_MODO_SIMULACION') !== 'false',
        'La comisión de este pedido ya tiene una factura SRI emitida.',
      );
    }
  }

  const emisor = this.obtenerEmisorPlataforma();
  const fechaEmision = new Date();
  const ambiente: '1' | '2' =
    this.configService.get<string>('SRI_AMBIENTE') === '2' ? '2' : '1';
  const modoSimulacion =
    this.configService.get<string>('SRI_MODO_SIMULACION') !== 'false';

  const secuencial = await this.obtenerSiguienteSecuencial(null, '01');
  const estab = emisor.establecimiento.padStart(3, '0');
  const ptoEmi = emisor.puntoEmision.padStart(3, '0');
  const numeroFactura = `${estab}-${ptoEmi}-${secuencial}`;

  const claveAcceso = this.keyGenerator.generarClaveAcceso({
    fechaEmision,
    tipoComprobante: '01',
    rucEmisor: emisor.identificacionFiscal,
    ambiente,
    establecimiento: estab,
    puntoEmision: ptoEmi,
    secuencial,
  });

  const dto: EmitirFacturaPruebaDto = {
    clienteTipoIdentificacion: this.detectarTipoIdentificacion(params.clienteRuc),
    clienteIdentificacion: params.clienteRuc,
    clienteRazonSocial: params.clienteRazonSocial,
    clienteEmail: params.clienteEmail ?? undefined,
    formaPago: '20',
    items: [
      {
        codigoPrincipal: params.numeroFacturaPlataforma,
        descripcion: `Comisión por uso de plataforma BigBan — Pedido #${params.numeroPedido}`,
        cantidad: 1,
        precioUnitario: Number(params.montoComision),
        tarifaIva: params.tarifaIva ?? 0,
      },
    ],
  };

  const resultadoXml = this.xmlBuilder.construirFacturaXml({
    vendedor: emisor,
    claveAcceso,
    secuencial,
    ambiente,
    fechaEmision,
    datosFactura: dto,
  });

  // Flujo 1: Modo Simulación
  if (modoSimulacion) {
    const facturaSimulada = this.facturaRepo.create({
      vendedorId: null,
      pedidoId: params.pedidoId ?? null,
      tipoComprobante: '01',
      secuencial,
      numeroFactura,
      claveAcceso,
      ambiente,
      estadoSri: EstadoComprobanteSri.AUTORIZADA,
      clienteTipoIdentificacion: dto.clienteTipoIdentificacion,
      clienteIdentificacion: dto.clienteIdentificacion,
      clienteRazonSocial: dto.clienteRazonSocial,
      clienteEmail: dto.clienteEmail ?? null,
      subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
      subtotalIva15: resultadoXml.subtotalIva15,
      valorIva: resultadoXml.valorIva,
      importeTotal: resultadoXml.importeTotal,
      xmlGenerado: resultadoXml.xml,
      xmlAutorizado: resultadoXml.xml,
      fechaAutorizacion: new Date(),
      mensajesError: null,
    });
    const guardada = await this.facturaRepo.save(facturaSimulada);
    return this.formatearRespuestaFactura(
      guardada,
      true,
      `Factura de comisión ${numeroFactura} autorizada en MODO SIMULACIÓN.`,
    );
  }

  // Flujo 2: Firma XAdES-BES + Envío SOAP real al SRI
  const xmlFirmado = this.xmlSigner.firmarXmlXadesBes(resultadoXml.xml);
  let guardada = await this.facturaRepo.save(
    this.facturaRepo.create({
      vendedorId: null,
      pedidoId: params.pedidoId ?? null,
      tipoComprobante: '01',
      secuencial,
      numeroFactura,
      claveAcceso,
      ambiente,
      estadoSri: EstadoComprobanteSri.FIRMADA,
      clienteTipoIdentificacion: dto.clienteTipoIdentificacion,
      clienteIdentificacion: dto.clienteIdentificacion,
      clienteRazonSocial: dto.clienteRazonSocial,
      clienteEmail: dto.clienteEmail ?? null,
      subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
      subtotalIva15: resultadoXml.subtotalIva15,
      valorIva: resultadoXml.valorIva,
      importeTotal: resultadoXml.importeTotal,
      xmlGenerado: xmlFirmado,
      xmlAutorizado: null,
      fechaAutorizacion: null,
      mensajesError: null,
    }),
  );

  const respRecepcion = await this.soapClient.enviarComprobante(xmlFirmado, ambiente);
  if (respRecepcion.estado !== 'RECIBIDA') {
    guardada.estadoSri = EstadoComprobanteSri.DEVUELTA;
    guardada.mensajesError = respRecepcion.mensajes.join(' | ') || 'Devuelta por el SRI.';
    guardada = await this.facturaRepo.save(guardada);
    return this.formatearRespuestaFactura(guardada, false, `SRI devolvió: ${guardada.mensajesError}`);
  }

  guardada.estadoSri = EstadoComprobanteSri.RECIBIDA;
  guardada = await this.facturaRepo.save(guardada);
  await new Promise((resolve) => setTimeout(resolve, 2000));

  const respAutorizacion = await this.soapClient.consultarAutorizacion(claveAcceso, ambiente);
  if (respAutorizacion.estado === 'AUTORIZADO') {
    guardada.estadoSri = EstadoComprobanteSri.AUTORIZADA;
    guardada.xmlAutorizado = respAutorizacion.comprobanteAutorizadoXml || xmlFirmado;
    guardada.fechaAutorizacion = respAutorizacion.fechaAutorizacion || new Date();
    guardada.mensajesError = null;
  } else if (respAutorizacion.estado === 'NO AUTORIZADO') {
    guardada.estadoSri = EstadoComprobanteSri.NO_AUTORIZADA;
    guardada.mensajesError = respAutorizacion.mensajes.join(' | ') || 'No autorizada por el SRI.';
  } else {
    guardada.mensajesError = respAutorizacion.mensajes.join(' | ') || 'Pendiente de autorización.';
  }

  guardada = await this.facturaRepo.save(guardada);
  return this.formatearRespuestaFactura(
    guardada,
    false,
    guardada.estadoSri === EstadoComprobanteSri.AUTORIZADA
      ? `¡Factura de comisión ${numeroFactura} AUTORIZADA por el SRI!`
      : `Estado SRI: ${guardada.estadoSri}. ${guardada.mensajesError ?? ''}`,
  );
}

async generarRidePorId(facturaId: string): Promise<{ buffer: Buffer; filename: string }> {
  const factura = await this.facturaRepo.findOne({
    where: { id: facturaId },
    relations: { vendedor: true },
  });
  if (!factura) {
    throw new NotFoundException('La factura solicitada no existe.');
  }
  const facturaConEmisor = factura.vendedor
    ? factura
    : ({ ...factura, vendedor: this.obtenerEmisorPlataforma() } as FacturaSriEntity);

  const buffer = await this.ridePdf.generarRidePdf(facturaConEmisor);
  return { buffer, filename: `RIDE-COM-${factura.numeroFactura}.pdf` };
}
}