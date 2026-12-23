import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js';
import { FacturaSriEntity } from '../entities/factura-sri.entity';

interface DetalleRide {
  codigo: string;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  descuento: string;
  precioTotalSinImpuesto: string;
}

@Injectable()
export class SriRidePdfService {
  async generarRidePdf(factura: FacturaSriEntity): Promise<Buffer> {
    const xml = factura.xmlAutorizado || factura.xmlGenerado || '';
    const esNotaCredito = factura.tipoComprobante === '04';

    // Datos extraídos directamente del XML para garantizar coincidencia con el SRI
    const razonSocialEmisor =
      this.extraerTag(xml, 'razonSocial') ||
      (factura.vendedor as any)?.razonSocial ||
      (factura.vendedor as any)?.nombreComercial ||
      'EMISOR';
    const nombreComercial =
      this.extraerTag(xml, 'nombreComercial') || razonSocialEmisor;
    const rucEmisor =
      this.extraerTag(xml, 'ruc') ||
      (factura.vendedor as any)?.identificacionFiscal ||
      'N/D';
    const dirMatriz =
      this.extraerTag(xml, 'dirMatriz') ||
      (factura.vendedor as any)?.direccion ||
      'Ecuador';
    const obligadoContabilidad =
      this.extraerTag(xml, 'obligadoContabilidad') || 'NO';
    const motivoNc = esNotaCredito ? this.extraerTag(xml, 'motivo') || factura.mensajesError || '' : '';
    const numDocModificado = esNotaCredito ? this.extraerTag(xml, 'numDocModificado') : '';
    const detalles = this.extraerDetalles(xml);

    // Código de barras Code 128 de la clave de acceso de 49 dígitos
    const barcodePng = await bwipjs.toBuffer({
      bcid: 'code128',
      text: factura.claveAcceso,
      scale: 2,
      height: 10,
      includetext: false,
    });

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 32 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageLeft = 32;
      const contentWidth = 531;
      const leftBoxW = 258;
      const rightBoxX = pageLeft + leftBoxW + 15;
      const rightBoxW = contentWidth - leftBoxW - 15;
      const topY = 32;

      // ── Bloque izquierdo: Datos del emisor ──
      doc.roundedRect(pageLeft, topY, leftBoxW, 175, 4).stroke('#CBD5E1');
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor('#1F6F43')
        .text(nombreComercial, pageLeft + 12, topY + 14, { width: leftBoxW - 24 });

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#1E293B')
        .text(razonSocialEmisor, pageLeft + 12, doc.y + 8, { width: leftBoxW - 24 });

      doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
      doc.text(`R.U.C.: ${rucEmisor}`, pageLeft + 12, doc.y + 8, { width: leftBoxW - 24 });
      doc.text(`Dirección Matriz: ${dirMatriz}`, pageLeft + 12, doc.y + 5, { width: leftBoxW - 24 });
      doc.text(
        `Obligado a llevar contabilidad: ${obligadoContabilidad}`,
        pageLeft + 12,
        doc.y + 5,
        { width: leftBoxW - 24 },
      );

      if (factura.ambiente === '1') {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#B45309')
          .text(
            'AMBIENTE DE PRUEBAS — SIN VALIDEZ TRIBUTARIA',
            pageLeft + 12,
            topY + 150,
            { width: leftBoxW - 24 },
          );
      }

      // ── Bloque derecho: Datos SRI y código de barras ──
      doc.roundedRect(rightBoxX, topY, rightBoxW, 175, 4).stroke('#CBD5E1');
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#0F172A')
        .text(`R.U.C.: ${rucEmisor}`, rightBoxX + 12, topY + 12);

      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#1F6F43')
        .text(esNotaCredito ? 'NOTA DE CRÉDITO' : 'FACTURA', rightBoxX + 12, topY + 28);

      doc
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .fillColor('#0F172A')
        .text(`No. ${factura.numeroFactura}`, rightBoxX + 12, topY + 46);

      doc.font('Helvetica').fontSize(7.5).fillColor('#334155');
      doc.text('NÚMERO DE AUTORIZACIÓN:', rightBoxX + 12, topY + 64);
      doc
        .font('Helvetica-Bold')
        .fontSize(6.6)
        .text(factura.claveAcceso, rightBoxX + 12, topY + 74, { width: rightBoxW - 24 });

      const fechaAutTxt = factura.fechaAutorizacion
        ? new Date(factura.fechaAutorizacion).toLocaleString('es-EC', {
            timeZone: 'America/Guayaquil',
          })
        : 'PENDIENTE';

      doc.font('Helvetica').fontSize(7.5);
      doc.text(`FECHA AUTORIZACIÓN: ${fechaAutTxt}`, rightBoxX + 12, topY + 89);
      doc.text(
        `AMBIENTE: ${factura.ambiente === '2' ? 'PRODUCCIÓN' : 'PRUEBAS'}`,
        rightBoxX + 12,
        topY + 101,
      );
      doc.text(`ESTADO SRI: ${factura.estadoSri}`, rightBoxX + 12, topY + 113);

      doc.text('CLAVE DE ACCESO:', rightBoxX + 12, topY + 126);
      doc.image(barcodePng, rightBoxX + 12, topY + 136, {
        width: rightBoxW - 24,
        height: 24,
      });
      doc
        .font('Helvetica')
        .fontSize(6.3)
        .text(factura.claveAcceso, rightBoxX + 12, topY + 162, {
          width: rightBoxW - 24,
          align: 'center',
        });

      // ── Bloque comprador ──
      let y = topY + 190;
      const buyerH = esNotaCredito ? 74 : 56;
      doc.roundedRect(pageLeft, y, contentWidth, buyerH, 4).stroke('#CBD5E1');

      const fechaEmisionTxt = new Date(factura.fechaEmision).toLocaleDateString('es-EC', {
        timeZone: 'America/Guayaquil',
      });

      doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
      doc.text(
        `Razón Social / Nombres: ${factura.clienteRazonSocial}`,
        pageLeft + 12,
        y + 10,
        { width: 320 },
      );
      doc.text(
        `Identificación: ${factura.clienteIdentificacion}`,
        pageLeft + 345,
        y + 10,
        { width: 175 },
      );
      doc.text(`Fecha Emisión: ${fechaEmisionTxt}`, pageLeft + 12, y + 28, { width: 220 });
      if (factura.clienteEmail) {
        doc.text(`Email: ${factura.clienteEmail}`, pageLeft + 240, y + 28, { width: 280 });
      }
      if (esNotaCredito) {
        doc.text(
          `Comprobante que modifica: Factura ${numDocModificado || 'N/D'}`,
          pageLeft + 12,
          y + 44,
          { width: 280 },
        );
        doc.text(`Motivo: ${motivoNc || 'Anulación / Devolución'}`, pageLeft + 12, y + 57, {
          width: contentWidth - 24,
        });
      }

      // ── Tabla de ítems ──
      y += buyerH + 14;
      const colX = {
        codigo: pageLeft + 6,
        desc: pageLeft + 78,
        cant: pageLeft + 318,
        pu: pageLeft + 372,
        dscto: pageLeft + 428,
        total: pageLeft + 474,
      };

      doc.rect(pageLeft, y, contentWidth, 22).fill('#1F6F43');
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
      doc.text('Código', colX.codigo, y + 7, { width: 66 });
      doc.text('Descripción', colX.desc, y + 7, { width: 230 });
      doc.text('Cant.', colX.cant, y + 7, { width: 46, align: 'right' });
      doc.text('P. Unit.', colX.pu, y + 7, { width: 48, align: 'right' });
      doc.text('Dscto.', colX.dscto, y + 7, { width: 40, align: 'right' });
      doc.text('Subtotal', colX.total, y + 7, { width: 50, align: 'right' });

      y += 22;
      doc.font('Helvetica').fontSize(8).fillColor('#1E293B');

      const filas =
        detalles.length > 0
          ? detalles
          : [
              {
                codigo: factura.secuencial,
                descripcion: esNotaCredito
                  ? 'Anulación de comprobante electrónico'
                  : 'Consumo / Pedido',
                cantidad: '1.00',
                precioUnitario: Number(factura.subtotalSinImpuestos).toFixed(2),
                descuento: '0.00',
                precioTotalSinImpuesto: Number(factura.subtotalSinImpuestos).toFixed(2),
              },
            ];

      for (const item of filas) {
        const descH = doc.heightOfString(item.descripcion, { width: 230 });
        const rowH = Math.max(20, descH + 10);

        if (y + rowH > 720) {
          doc.addPage();
          y = 36;
        }

        doc.rect(pageLeft, y, contentWidth, rowH).stroke('#E2E8F0');
        doc.text(item.codigo.slice(0, 14), colX.codigo, y + 6, { width: 66 });
        doc.text(item.descripcion, colX.desc, y + 6, { width: 230 });
        doc.text(Number(item.cantidad).toFixed(2), colX.cant, y + 6, {
          width: 46,
          align: 'right',
        });
        doc.text(Number(item.precioUnitario).toFixed(2), colX.pu, y + 6, {
          width: 48,
          align: 'right',
        });
        doc.text(Number(item.descuento).toFixed(2), colX.dscto, y + 6, {
          width: 40,
          align: 'right',
        });
        doc.text(Number(item.precioTotalSinImpuesto).toFixed(2), colX.total, y + 6, {
          width: 50,
          align: 'right',
        });

        y += rowH;
      }

      // ── Totales ──
      y += 14;
      const totX = pageLeft + 321;
      const totW = 210;
      const subSinImp = Number(factura.subtotalSinImpuestos);
      const subIva15 = Number(factura.subtotalIva15);
      const subIva0 = Math.max(0, subSinImp - subIva15);
      const valIva = Number(factura.valorIva);
      const total = Number(factura.importeTotal);

      const lineasTotales: Array<[string, number, boolean?]> = [
        ['SUBTOTAL 15%', subIva15],
        ['SUBTOTAL 0%', subIva0],
        ['SUBTOTAL SIN IMPUESTOS', subSinImp],
        ['IVA 15%', valIva],
        ['VALOR TOTAL', total, true],
      ];

      for (const [label, valor, resaltar] of lineasTotales) {
        if (resaltar) {
          doc.rect(totX, y, totW, 20).fill('#F1F5F9');
        }
        doc.rect(totX, y, totW, 20).stroke('#CBD5E1');
        doc
          .font(resaltar ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(resaltar ? 9 : 8)
          .fillColor('#0F172A');
        doc.text(label, totX + 8, y + 6, { width: 128 });
        doc.text(`$ ${valor.toFixed(2)}`, totX + 136, y + 6, {
          width: 66,
          align: 'right',
        });
        y += 20;
      }

      // ── Pie de página ──
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#64748B')
        .text(
          'RIDE generado electrónicamente por BigBangDelivery. Este documento es una representación impresa del comprobante electrónico XML.',
          pageLeft,
          778,
          { width: contentWidth, align: 'center' },
        );

      doc.end();
    });
  }

  private extraerTag(xml: string, tag: string): string {
    const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
    return match ? this.decodificarXml(match[1].trim()) : '';
  }

  private extraerDetalles(xml: string): DetalleRide[] {
    const matches = xml.match(/<detalle>[\s\S]*?<\/detalle>/gi) ?? [];
    return matches.map((bloque) => ({
      codigo:
        this.extraerTag(bloque, 'codigoPrincipal') ||
        this.extraerTag(bloque, 'codigoInterno') ||
        '-',
      descripcion: this.extraerTag(bloque, 'descripcion') || '-',
      cantidad: this.extraerTag(bloque, 'cantidad') || '1',
      precioUnitario: this.extraerTag(bloque, 'precioUnitario') || '0',
      descuento: this.extraerTag(bloque, 'descuento') || '0',
      precioTotalSinImpuesto: this.extraerTag(bloque, 'precioTotalSinImpuesto') || '0',
    }));
  }

  private decodificarXml(texto: string): string {
    return texto
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
  }
}