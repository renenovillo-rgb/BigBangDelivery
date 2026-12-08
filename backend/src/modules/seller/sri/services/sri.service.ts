import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { FacturaSriEntity, EstadoComprobanteSri } from '../entities/factura-sri.entity';
import { SriKeyGeneratorService } from './sri-key-generator.service';
import { SriXmlBuilderService } from './sri-xml-builder.service';
import { SriXmlSignerService } from './sri-xml-signer.service';
import { SriSoapClientService } from './sri-soap-client.service';
import { EmitirFacturaPruebaDto } from '../dto/emitir-factura-prueba.dto';
import { PerfilVendedorEntity } from '../../entities/perfil-vendedor.entity';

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
  ) {}

  private async getVendedorAutenticado(usuarioId: string): Promise<PerfilVendedorEntity> {
    const perfil = await this.perfilRepo.findOne({ where: { usuarioId } });
    if (!perfil) {
      throw new NotFoundException('No se encontró un perfil de vendedor asociado a este usuario.');
    }
    return perfil;
  }

  private async obtenerSiguienteSecuencial(vendedorId: string): Promise<string> {
    const ultimaFactura = await this.facturaRepo.findOne({
      where: { vendedorId },
      order: { secuencial: 'DESC' },
    });

    const siguienteNumero = ultimaFactura ? Number(ultimaFactura.secuencial) + 1 : 1;
    return String(siguienteNumero).padStart(9, '0');
  }

  async emitirFacturaPrueba(usuarioId: string, dto: EmitirFacturaPruebaDto) {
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
        pedidoId: null,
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
      pedidoId: null,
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

  async listarFacturas(usuarioId: string) {
    const vendedor = await this.getVendedorAutenticado(usuarioId);
    return this.facturaRepo.find({
      where: { vendedorId: vendedor.id },
      select: {
        id: true,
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
}