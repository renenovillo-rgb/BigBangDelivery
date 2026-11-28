import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import * as https from 'https';

export interface RespuestaRecepcionSri {
  estado: 'RECIBIDA' | 'DEVUELTA' | 'ERROR_CONEXION';
  mensajes: string[];
}

export interface RespuestaAutorizacionSri {
  estado: 'AUTORIZADO' | 'NO AUTORIZADO' | 'EN PROCESO' | 'ERROR_CONEXION';
  numeroAutorizacion?: string;
  fechaAutorizacion?: Date;
  comprobanteAutorizadoXml?: string;
  mensajes: string[];
}

@Injectable()
export class SriSoapClientService {
  private readonly logger = new Logger(SriSoapClientService.name);

  // Agente HTTPS tolerante a cadenas TLS intermedias de servidores gubernamentales del SRI
  private readonly httpsAgent = new https.Agent({
    rejectUnauthorized: false,
  });

  constructor(private readonly configService: ConfigService) {}

  private getUrls(ambiente: '1' | '2') {
    if (ambiente === '2') {
      return {
        recepcion:
          this.configService.get<string>('SRI_URL_RECEPCION_PROD') ||
          'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline',
        autorizacion:
          this.configService.get<string>('SRI_URL_AUTORIZACION_PROD') ||
          'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline',
      };
    }

    return {
      recepcion: (
        this.configService.get<string>('SRI_URL_RECEPCION_TEST') ||
        'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline'
      ).replace(/\?wsdl$/i, ''),
      autorizacion: (
        this.configService.get<string>('SRI_URL_AUTORIZACION_TEST') ||
        'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline'
      ).replace(/\?wsdl$/i, ''),
    };
  }

  /**
   * Paso 1 del flujo SRI: Envía el XML firmado en Base64 a RecepcionComprobantesOffline
   */
  async enviarComprobante(
    xmlFirmado: string,
    ambiente: '1' | '2',
  ): Promise<RespuestaRecepcionSri> {
    const { recepcion } = this.getUrls(ambiente);
    const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');

    const soapEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.recepcion">
  <soapenv:Header/>
  <soapenv:Body>
    <ec:validarComprobante>
      <xml>${xmlBase64}</xml>
    </ec:validarComprobante>
  </soapenv:Body>
</soapenv:Envelope>`;

    try {
      const { data } = await axios.post<string>(recepcion, soapEnvelope, {
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: '',
        },
        timeout: 20000,
        httpsAgent: this.httpsAgent,
      });

      const estadoMatch = data.match(/<estado>([^<]+)<\/estado>/i);
      const estado = (estadoMatch?.[1]?.trim().toUpperCase() || 'DEVUELTA') as
        | 'RECIBIDA'
        | 'DEVUELTA';

      const mensajes = this.extraerMensajesSri(data);
      return { estado, mensajes };
    } catch (error: any) {
      this.logger.error(`Fallo SOAP en RecepcionComprobantesOffline: ${error.message}`);
      return {
        estado: 'ERROR_CONEXION',
        mensajes: [`Error de conexión con SRI Recepción: ${error.message}`],
      };
    }
  }

  /**
   * Paso 2 del flujo SRI: Consulta AutorizacionComprobantesOffline con la clave de 49 dígitos
   */
  async consultarAutorizacion(
    claveAcceso: string,
    ambiente: '1' | '2',
  ): Promise<RespuestaAutorizacionSri> {
    const { autorizacion } = this.getUrls(ambiente);

    const soapEnvelope = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
  <soapenv:Header/>
  <soapenv:Body>
    <ec:autorizacionComprobante>
      <claveAccesoComprobante>${claveAcceso}</claveAccesoComprobante>
    </ec:autorizacionComprobante>
  </soapenv:Body>
</soapenv:Envelope>`;

    try {
      const { data } = await axios.post<string>(autorizacion, soapEnvelope, {
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: '',
        },
        timeout: 20000,
        httpsAgent: this.httpsAgent,
      });

      const estadoMatch = data.match(/<estado>([^<]+)<\/estado>/i);
      const estadoRaw = estadoMatch?.[1]?.trim().toUpperCase();

      if (!estadoRaw) {
        return {
          estado: 'EN PROCESO',
          mensajes: ['El SRI aún no registra respuesta para esta clave de acceso.'],
        };
      }

      const numAutMatch = data.match(/<numeroAutorizacion>([^<]+)<\/numeroAutorizacion>/i);
      const fechaAutMatch = data.match(/<fechaAutorizacion>([^<]+)<\/fechaAutorizacion>/i);
      const comprobanteMatch = data.match(/<comprobante><!\[CDATA\[([\s\S]*?)\]\]><\/comprobante>/i);

      const mensajes = this.extraerMensajesSri(data);

      return {
        estado: estadoRaw === 'AUTORIZADO' ? 'AUTORIZADO' : 'NO AUTORIZADO',
        numeroAutorizacion: numAutMatch?.[1]?.trim(),
        fechaAutorizacion: fechaAutMatch?.[1] ? new Date(fechaAutMatch[1].trim()) : undefined,
        comprobanteAutorizadoXml: comprobanteMatch?.[1]?.trim(),
        mensajes,
      };
    } catch (error: any) {
      this.logger.error(`Fallo SOAP en AutorizacionComprobantesOffline: ${error.message}`);
      return {
        estado: 'ERROR_CONEXION',
        mensajes: [`Error de conexión con SRI Autorización: ${error.message}`],
      };
    }
  }

  private extraerMensajesSri(soapXml: string): string[] {
    const bloques = soapXml.match(/<mensaje>[\s\S]*?<\/mensaje>/gi) || [];
    return bloques.map((bloque) => {
      const id = bloque.match(/<identificador>([^<]*)<\/identificador>/i)?.[1] || '';
      const msg = bloque.match(/<mensaje>([^<]*)<\/mensaje>/i)?.[1] || '';
      const info =
        bloque.match(/<informacionAdicional>([^<]*)<\/informacionAdicional>/i)?.[1] || '';
      return `[${id}] ${msg}${info ? ` - ${info}` : ''}`.trim();
    });
  }
}