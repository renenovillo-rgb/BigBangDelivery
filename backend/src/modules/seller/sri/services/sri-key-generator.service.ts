import { Injectable, BadRequestException } from '@nestjs/common';

export interface DatosClaveAcceso {
  fechaEmision: Date;
  tipoComprobante?: string; // '01' = Factura
  rucEmisor: string;        // 13 dígitos
  ambiente: '1' | '2';      // '1' = Pruebas, '2' = Producción
  establecimiento: string;  // 3 dígitos (ej. '001')
  puntoEmision: string;     // 3 dígitos (ej. '001')
  secuencial: string;       // 9 dígitos (ej. '000000001')
  codigoNumerico?: string;  // 8 dígitos aleatorios o internos
  tipoEmision?: '1';        // '1' = Emisión normal
}

@Injectable()
export class SriKeyGeneratorService {
  /**
   * Genera la clave de acceso oficial del SRI de 49 dígitos
   */
  generarClaveAcceso(datos: DatosClaveAcceso): string {
    const rucLimpio = datos.rucEmisor.trim();
    if (!/^\d{13}$/.test(rucLimpio)) {
      throw new BadRequestException(
        `El RUC del emisor debe tener exactamente 13 dígitos numéricos (recibido: "${rucLimpio}").`,
      );
    }

    const fechaStr = this.formatearFechaEcuador(datos.fechaEmision); // 8 dígitos: ddmmaaaa
    const tipoComprobante = (datos.tipoComprobante || '01').padStart(2, '0'); // 2 dígitos
    const ambiente = datos.ambiente; // 1 dígito ('1' pruebas)
    const serie =
      datos.establecimiento.padStart(3, '0') +
      datos.puntoEmision.padStart(3, '0'); // 6 dígitos
    const secuencial = datos.secuencial.padStart(9, '0'); // 9 dígitos
    const codigoNumerico = (
      datos.codigoNumerico || this.generarCodigoNumerico8Digitos()
    ).padStart(8, '0'); // 8 dígitos
    const tipoEmision = datos.tipoEmision || '1'; // 1 dígito

    const clave48 = `${fechaStr}${tipoComprobante}${rucLimpio}${ambiente}${serie}${secuencial}${codigoNumerico}${tipoEmision}`;

    if (clave48.length !== 48) {
      throw new Error(`Error interno: la base de la clave tiene ${clave48.length} dígitos en lugar de 48.`);
    }

    const digitoVerificador = this.calcularModulo11(clave48);
    return `${clave48}${digitoVerificador}`;
  }

  /**
   * Formatea la fecha en zona horaria America/Guayaquil como ddmmaaaa
   */
  private formatearFechaEcuador(fecha: Date): string {
    const partes = new Intl.DateTimeFormat('es-EC', {
      timeZone: 'America/Guayaquil',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(fecha);

    const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
    const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
    const anio = partes.find((p) => p.type === 'year')?.value ?? '2026';

    return `${dia}${mes}${anio}`;
  }

  /**
   * Genera un código numérico aleatorio de 8 dígitos
   */
  private generarCodigoNumerico8Digitos(): string {
    const num = Math.floor(10000000 + Math.random() * 90000000);
    return String(num);
  }

  /**
   * Algoritmo oficial Módulo 11 del SRI (ponderación cíclica de 2 a 7 de derecha a izquierda)
   */
  calcularModulo11(cadena48: string): number {
    let suma = 0;
    let factor = 2;

    for (let i = cadena48.length - 1; i >= 0; i--) {
      suma += Number(cadena48[i]) * factor;
      factor = factor === 7 ? 2 : factor + 1;
    }

    const residuo = suma % 11;
    const resultado = 11 - residuo;

    if (resultado === 11) return 0;
    if (resultado === 10) return 1;
    return resultado;
  }
}