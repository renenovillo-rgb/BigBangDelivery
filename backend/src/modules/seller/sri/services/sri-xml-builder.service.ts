import { Injectable } from '@nestjs/common';
import { EmitirFacturaPruebaDto } from '../dto/emitir-factura-prueba.dto';
import { PerfilVendedorEntity } from '../../entities/perfil-vendedor.entity';

export interface ResultadoCalculoXml {
  xml: string;
  subtotalSinImpuestos: number;
  subtotalIva15: number;
  valorIva: number;
  importeTotal: number;
}

@Injectable()
export class SriXmlBuilderService {
  /**
   * Construye el XML de Factura v2.1.0 cumpliendo la ficha técnica del SRI
   */
  construirFacturaXml(params: {
    vendedor: PerfilVendedorEntity;
    claveAcceso: string;
    secuencial: string;
    ambiente: '1' | '2';
    fechaEmision: Date;
    datosFactura: EmitirFacturaPruebaDto;
  }): ResultadoCalculoXml {
    const { vendedor, claveAcceso, secuencial, ambiente, fechaEmision, datosFactura } = params;

    let subtotalIva15 = 0;
    let subtotalIva0 = 0;
    let totalDescuento = 0;
    let valorIva15Total = 0;

    const detallesXml = datosFactura.items
      .map((item) => {
        const tarifa = item.tarifaIva ?? 15;
        const descuento = Number((item.descuento ?? 0).toFixed(2));
        const precioTotalSinImpuesto = Number(
          (item.cantidad * item.precioUnitario - descuento).toFixed(2),
        );

        const codigoPorcentaje = tarifa === 15 ? '4' : '0';
        const valorImpuestoItem =
          tarifa === 15 ? Number((precioTotalSinImpuesto * 0.15).toFixed(2)) : 0;

        totalDescuento += descuento;
        if (tarifa === 15) {
          subtotalIva15 += precioTotalSinImpuesto;
          valorIva15Total += valorImpuestoItem;
        } else {
          subtotalIva0 += precioTotalSinImpuesto;
        }

        return `    <detalle>
      <codigoPrincipal>${this.escaparXml(item.codigoPrincipal)}</codigoPrincipal>
      <descripcion>${this.escaparXml(item.descripcion)}</descripcion>
      <cantidad>${item.cantidad.toFixed(2)}</cantidad>
      <precioUnitario>${item.precioUnitario.toFixed(4)}</precioUnitario>
      <descuento>${descuento.toFixed(2)}</descuento>
      <precioTotalSinImpuesto>${precioTotalSinImpuesto.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>${codigoPorcentaje}</codigoPorcentaje>
          <tarifa>${tarifa.toFixed(2)}</tarifa>
          <baseImponible>${precioTotalSinImpuesto.toFixed(2)}</baseImponible>
          <valor>${valorImpuestoItem.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`;
      })
      .join('\n');

    const subtotalSinImpuestos = Number((subtotalIva15 + subtotalIva0).toFixed(2));
    const valorIva = Number(valorIva15Total.toFixed(2));
    const importeTotal = Number((subtotalSinImpuestos + valorIva).toFixed(2));
    const fechaEmisionStr = this.formatearFechaSri(fechaEmision);
    const formaPago = datosFactura.formaPago || '20';

    const totalImpuestosBloques: string[] = [];
    if (subtotalIva15 > 0) {
      totalImpuestosBloques.push(`      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>4</codigoPorcentaje>
        <baseImponible>${subtotalIva15.toFixed(2)}</baseImponible>
        <valor>${valorIva.toFixed(2)}</valor>
      </totalImpuesto>`);
    }
    if (subtotalIva0 > 0) {
      totalImpuestosBloques.push(`      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>0</codigoPorcentaje>
        <baseImponible>${subtotalIva0.toFixed(2)}</baseImponible>
        <valor>0.00</valor>
      </totalImpuesto>`);
    }

    const bloqueRimpe = vendedor.contribuyenteRimpe
      ? `\n    <contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE</contribuyenteRimpe>`
      : '';

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<factura id="comprobante" version="2.1.0">
  <infoTributaria>
    <ambiente>${ambiente}</ambiente>
    <tipoEmision>1</tipoEmision>
    <razonSocial>${this.escaparXml(process.env.SRI_RAZON_SOCIAL || vendedor.nombreComercial)}</razonSocial>
    <nombreComercial>${this.escaparXml(vendedor.nombreComercial)}</nombreComercial>
    <ruc>${this.escaparXml(vendedor.identificacionFiscal)}</ruc>
    <claveAcceso>${claveAcceso}</claveAcceso>
    <codDoc>01</codDoc>
    <estab>${vendedor.establecimiento.padStart(3, '0')}</estab>
    <ptoEmi>${vendedor.puntoEmision.padStart(3, '0')}</ptoEmi>
    <secuencial>${secuencial.padStart(9, '0')}</secuencial>
    <dirMatriz>${this.escaparXml(vendedor.direccionNegocio)}</dirMatriz>${bloqueRimpe}
  </infoTributaria>
  <infoFactura>
    <fechaEmision>${fechaEmisionStr}</fechaEmision>
    <dirEstablecimiento>${this.escaparXml(vendedor.direccionNegocio)}</dirEstablecimiento>
    <obligadoContabilidad>${vendedor.obligadoContabilidad ? 'SI' : 'NO'}</obligadoContabilidad>
    <tipoIdentificacionComprador>${datosFactura.clienteTipoIdentificacion}</tipoIdentificacionComprador>
    <razonSocialComprador>${this.escaparXml(datosFactura.clienteRazonSocial)}</razonSocialComprador>
    <identificacionComprador>${this.escaparXml(datosFactura.clienteIdentificacion)}</identificacionComprador>
    <direccionComprador>${this.escaparXml(datosFactura.clienteDireccion || 'Cuenca, Ecuador')}</direccionComprador>
    <totalSinImpuestos>${subtotalSinImpuestos.toFixed(2)}</totalSinImpuestos>
    <totalDescuento>${totalDescuento.toFixed(2)}</totalDescuento>
    <totalConImpuestos>
${totalImpuestosBloques.join('\n')}
    </totalConImpuestos>
    <propina>0.00</propina>
    <importeTotal>${importeTotal.toFixed(2)}</importeTotal>
    <moneda>DOLAR</moneda>
    <pagos>
      <pago>
        <formaPago>${formaPago}</formaPago>
        <total>${importeTotal.toFixed(2)}</total>
      </pago>
    </pagos>
  </infoFactura>
  <detalles>
${detallesXml}
  </detalles>
  <infoAdicional>
    <campoAdicional nombre="Email">${this.escaparXml(datosFactura.clienteEmail || vendedor.email)}</campoAdicional>
    <campoAdicional nombre="Plataforma">BigBangDelivery</campoAdicional>
  </infoAdicional>
</factura>`;

    return {
      xml,
      subtotalSinImpuestos,
      subtotalIva15: Number(subtotalIva15.toFixed(2)),
      valorIva,
      importeTotal,
    };
  }

  /**
   * Construye el XML de Nota de Crédito v1.1.0 cumpliendo la ficha técnica del SRI
   */
  construirNotaCreditoXml(params: {
    vendedor: PerfilVendedorEntity;
    claveAcceso: string;
    secuencial: string;
    ambiente: '1' | '2';
    fechaEmision: Date;
    facturaOriginal: {
      numeroFactura: string;
      fechaEmision: Date;
      clienteTipoIdentificacion: string;
      clienteIdentificacion: string;
      clienteRazonSocial: string;
      clienteEmail?: string | null;
    };
    motivo: string;
    items: Array<{
      codigoPrincipal: string;
      descripcion: string;
      cantidad: number;
      precioUnitario: number;
      descuento?: number;
      tarifaIva?: number;
    }>;
  }): ResultadoCalculoXml {
    const {
      vendedor,
      claveAcceso,
      secuencial,
      ambiente,
      fechaEmision,
      facturaOriginal,
      motivo,
      items,
    } = params;

    let subtotalIva15 = 0;
    let subtotalIva0 = 0;
    let valorIva15Total = 0;

    const detallesXml = items
      .map((item) => {
        const tarifa = item.tarifaIva ?? 15;
        const descuento = Number((item.descuento ?? 0).toFixed(2));
        const precioTotalSinImpuesto = Number(
          (item.cantidad * item.precioUnitario - descuento).toFixed(2),
        );

        const codigoPorcentaje = tarifa === 15 ? '4' : '0';
        const valorImpuestoItem =
          tarifa === 15 ? Number((precioTotalSinImpuesto * 0.15).toFixed(2)) : 0;

        if (tarifa === 15) {
          subtotalIva15 += precioTotalSinImpuesto;
          valorIva15Total += valorImpuestoItem;
        } else {
          subtotalIva0 += precioTotalSinImpuesto;
        }

        return `    <detalle>
      <codigoInterno>${this.escaparXml(item.codigoPrincipal)}</codigoInterno>
      <descripcion>${this.escaparXml(item.descripcion)}</descripcion>
      <cantidad>${item.cantidad.toFixed(2)}</cantidad>
      <precioUnitario>${item.precioUnitario.toFixed(4)}</precioUnitario>
      <descuento>${descuento.toFixed(2)}</descuento>
      <precioTotalSinImpuesto>${precioTotalSinImpuesto.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>${codigoPorcentaje}</codigoPorcentaje>
          <tarifa>${tarifa.toFixed(2)}</tarifa>
          <baseImponible>${precioTotalSinImpuesto.toFixed(2)}</baseImponible>
          <valor>${valorImpuestoItem.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`;
      })
      .join('\n');

    const subtotalSinImpuestos = Number((subtotalIva15 + subtotalIva0).toFixed(2));
    const valorIva = Number(valorIva15Total.toFixed(2));
    const importeTotal = Number((subtotalSinImpuestos + valorIva).toFixed(2));

    const fechaEmisionStr = this.formatearFechaSri(fechaEmision);
    const fechaSustentoStr = this.formatearFechaSri(new Date(facturaOriginal.fechaEmision));

    const totalImpuestosBloques: string[] = [];
    if (subtotalIva15 > 0) {
      totalImpuestosBloques.push(`      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>4</codigoPorcentaje>
        <baseImponible>${subtotalIva15.toFixed(2)}</baseImponible>
        <valor>${valorIva.toFixed(2)}</valor>
      </totalImpuesto>`);
    }
    if (subtotalIva0 > 0) {
      totalImpuestosBloques.push(`      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>0</codigoPorcentaje>
        <baseImponible>${subtotalIva0.toFixed(2)}</baseImponible>
        <valor>0.00</valor>
      </totalImpuesto>`);
    }

    const bloqueRimpe = vendedor.contribuyenteRimpe
      ? `\n    <contribuyenteRimpe>CONTRIBUYENTE RÉGIMEN RIMPE</contribuyenteRimpe>`
      : '';

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <notaCredito id="comprobante" version="1.1.0">
      <infoTributaria>
        <ambiente>${ambiente}</ambiente>
        <tipoEmision>1</tipoEmision>
        <razonSocial>${this.escaparXml(process.env.SRI_RAZON_SOCIAL || vendedor.nombreComercial)}</razonSocial>
        <nombreComercial>${this.escaparXml(vendedor.nombreComercial)}</nombreComercial>
        <ruc>${this.escaparXml(vendedor.identificacionFiscal)}</ruc>
        <claveAcceso>${claveAcceso}</claveAcceso>
        <codDoc>04</codDoc>
        <estab>${vendedor.establecimiento.padStart(3, '0')}</estab>
        <ptoEmi>${vendedor.puntoEmision.padStart(3, '0')}</ptoEmi>
        <secuencial>${secuencial.padStart(9, '0')}</secuencial>
        <dirMatriz>${this.escaparXml(vendedor.direccionNegocio)}</dirMatriz>${bloqueRimpe}
      </infoTributaria>
      <infoNotaCredito>
        <fechaEmision>${fechaEmisionStr}</fechaEmision>
        <dirEstablecimiento>${this.escaparXml(vendedor.direccionNegocio)}</dirEstablecimiento>
        <tipoIdentificacionComprador>${facturaOriginal.clienteTipoIdentificacion}</tipoIdentificacionComprador>
        <razonSocialComprador>${this.escaparXml(facturaOriginal.clienteRazonSocial)}</razonSocialComprador>
        <identificacionComprador>${this.escaparXml(facturaOriginal.clienteIdentificacion)}</identificacionComprador>
        <obligadoContabilidad>${vendedor.obligadoContabilidad ? 'SI' : 'NO'}</obligadoContabilidad>
        <codDocModificado>01</codDocModificado>
        <numDocModificado>${this.escaparXml(facturaOriginal.numeroFactura)}</numDocModificado>
        <fechaEmisionDocSustento>${fechaSustentoStr}</fechaEmisionDocSustento>
        <totalSinImpuestos>${subtotalSinImpuestos.toFixed(2)}</totalSinImpuestos>
        <valorModificacion>${importeTotal.toFixed(2)}</valorModificacion>
        <moneda>DOLAR</moneda>
        <totalConImpuestos>
    ${totalImpuestosBloques.join('\n')}
        </totalConImpuestos>
        <motivo>${this.escaparXml(motivo || 'Anulación de pedido')}</motivo>
      </infoNotaCredito>
      <detalles>
    ${detallesXml}
      </detalles>
      <infoAdicional>
        <campoAdicional nombre="Email">${this.escaparXml(facturaOriginal.clienteEmail || vendedor.email)}</campoAdicional>
        <campoAdicional nombre="Plataforma">BigBangDelivery</campoAdicional>
      </infoAdicional>
    </notaCredito>`;

    return {
      xml,
      subtotalSinImpuestos,
      subtotalIva15: Number(subtotalIva15.toFixed(2)),
      valorIva,
      importeTotal,
    };
  }

  /**
   * Formatea fecha como dd/mm/yyyy en hora oficial de Ecuador
   */
  private formatearFechaSri(fecha: Date): string {
    const partes = new Intl.DateTimeFormat('es-EC', {
      timeZone: 'America/Guayaquil',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(fecha);

    const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
    const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
    const anio = partes.find((p) => p.type === 'year')?.value ?? '2026';

    return `${dia}/${mes}/${anio}`;
  }

  /**
   * Evita corrupción de estructura XML cuando un nombre o descripción contiene &, <, >, " o '
   */
  private escaparXml(texto: string): string {
    return String(texto ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }
}