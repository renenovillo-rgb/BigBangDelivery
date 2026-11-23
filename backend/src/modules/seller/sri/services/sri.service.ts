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
    private readonly configService: ConfigService,
  ) {}

  private async getVendedorAutenticado(usuarioId: string): Promise<PerfilVendedorEntity> {
    const perfil = await this.perfilRepo.findOne({ where: { usuarioId } });
    if (!perfil) {
      throw new NotFoundException('No se encontró un perfil de vendedor asociado a este usuario.');
    }
    return perfil;
  }

  /**
   * Calcula el siguiente secuencial de 9 dígitos aislado por vendedor
   */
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

    const factura = this.facturaRepo.create({
      vendedorId: vendedor.id,
      pedidoId: null,
      secuencial,
      numeroFactura,
      claveAcceso,
      ambiente,
      estadoSri: modoSimulacion
        ? EstadoComprobanteSri.AUTORIZADA
        : EstadoComprobanteSri.PENDIENTE,
      clienteTipoIdentificacion: dto.clienteTipoIdentificacion,
      clienteIdentificacion: dto.clienteIdentificacion,
      clienteRazonSocial: dto.clienteRazonSocial,
      clienteEmail: dto.clienteEmail ?? null,
      subtotalSinImpuestos: resultadoXml.subtotalSinImpuestos,
      subtotalIva15: resultadoXml.subtotalIva15,
      valorIva: resultadoXml.valorIva,
      importeTotal: resultadoXml.importeTotal,
      xmlGenerado: resultadoXml.xml,
      xmlAutorizado: modoSimulacion ? resultadoXml.xml : null,
      fechaAutorizacion: modoSimulacion ? new Date() : null,
      mensajesError: null,
    });

    const guardada = await this.facturaRepo.save(factura);

    return {
      modoSimulacion,
      mensaje: modoSimulacion
        ? 'Factura generada y autorizada en MODO SIMULACIÓN local (pendiente certificado .p12).'
        : 'Factura generada en cola para firma y envío SOAP al SRI.',
      factura: {
        id: guardada.id,
        numeroFactura: guardada.numeroFactura,
        claveAcceso: guardada.claveAcceso,
        estadoSri: guardada.estadoSri,
        subtotalSinImpuestos: guardada.subtotalSinImpuestos,
        subtotalIva15: guardada.subtotalIva15,
        valorIva: guardada.valorIva,
        importeTotal: guardada.importeTotal,
        fechaEmision: guardada.fechaEmision,
        fechaAutorizacion: guardada.fechaAutorizacion,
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