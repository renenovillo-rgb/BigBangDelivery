import {
  Injectable,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as forge from 'node-forge';

@Injectable()
export class SriXmlSignerService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Firma un comprobante XML v2.1.0 del SRI usando el estándar XAdES-BES (enveloped)
   */
  firmarXmlXadesBes(xmlSinFirmar: string): string {
    const certPathRelativo =
      this.configService.get<string>('SRI_P12_PATH') ||
      this.configService.get<string>('SRI_CERT_PATH') ||
      './certs/firma.p12';
    const password =
      this.configService.get<string>('SRI_P12_PASSWORD') ||
      this.configService.get<string>('SRI_CERT_PASSWORD') ||
      '';

    const rutaAbsoluta = path.resolve(process.cwd(), certPathRelativo);

    if (!fs.existsSync(rutaAbsoluta)) {
      throw new BadRequestException(
        `No se encontró el archivo de firma electrónica (.p12) en: ${rutaAbsoluta}`,
      );
    }

    if (!password) {
      throw new BadRequestException(
        'La contraseña del certificado .p12 (SRI_P12_PASSWORD) no está configurada en .env.',
      );
    }

    try {
      const p12Buffer = fs.readFileSync(rutaAbsoluta);
      const p12Der = forge.util.createBuffer(p12Buffer.toString('binary'));
      const p12Asn1 = forge.asn1.fromDer(p12Der);
      const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password);

      // Extraer llave privada
      const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
      const shroudedKeyBag = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];
      const plainKeyBags = p12.getBags({ bagType: forge.pki.oids.keyBag });
      const plainKeyBag = plainKeyBags[forge.pki.oids.keyBag]?.[0];

      const privateKey = (shroudedKeyBag?.key || plainKeyBag?.key) as forge.pki.rsa.PrivateKey;
      if (!privateKey) {
        throw new Error('No se pudo extraer la llave privada del archivo .p12.');
      }

      // Extraer certificado de firma (excluyendo CAs intermedios si hay varios)
      const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
      const certsList = certBags[forge.pki.oids.certBag] || [];
      if (certsList.length === 0) {
        throw new Error('No se encontró ningún certificado X.509 dentro del .p12.');
      }

      const certBag =
        certsList.find((b) => {
          const bc = b.cert?.getExtension('basicConstraints') as { cA?: boolean } | undefined;
          return !bc?.cA;
        }) || certsList[0];

      const certificate = certBag.cert!;

      // Datos del certificado requeridos por XAdES-BES
      const certDerBytes = forge.asn1.toDer(forge.pki.certificateToAsn1(certificate)).getBytes();
      const certBase64 = this.formatearBase64(forge.util.encode64(certDerBytes));
      const certDigestSha1 = this.sha1Base64(certDerBytes);

      const issuerName = this.obtenerIssuerDnRfc2253(certificate);
      const serialNumberDecimal = this.hexToDecimal(certificate.serialNumber);

      const modulusBase64 = this.formatearBase64(
        forge.util.encode64(this.bigIntToBytes(privateKey.n)),
      );
      const exponentBase64 = forge.util.encode64(this.bigIntToBytes(privateKey.e));

      // IDs únicos para los nodos XAdES-BES
      const sufijo = Math.floor(100000 + Math.random() * 900000);
      const signatureId = `Signature${sufijo}`;
      const signedInfoId = `Signature-SignedInfo${sufijo}`;
      const signedPropertiesId = `SignedProperties${sufijo}`;
      const signedPropertiesRefId = `SignedPropertiesID${sufijo}`;
      const certificateId = `Certificate${sufijo}`;
      const referenceComprobanteId = `Reference-ID-${sufijo}`;
      const signatureValueId = `SignatureValue${sufijo}`;
      const objectId = `XadesObjectId${sufijo}`;
      const qualifyingPropertiesId = `QualifyingProperties${sufijo}`;

      const signingTime = this.obtenerFechaIsoEcuador(new Date());

      // 1. Digest del documento <factura> sin declaración <?xml ...?>
      const xmlLimpio = xmlSinFirmar.replace(/<\?xml[^?]*\?>\s*/i, '').trim();
      const digestComprobante = this.sha1Base64(forge.util.encodeUtf8(xmlLimpio));

      // 2. Construir SignedProperties (con namespaces heredados para canonicalización C14N)
      const signedPropertiesCanonica =
        `<etsi:SignedProperties xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${signedPropertiesId}">` +
        `<etsi:SignedSignatureProperties>` +
        `<etsi:SigningTime>${signingTime}</etsi:SigningTime>` +
        `<etsi:SigningCertificate>` +
        `<etsi:Cert>` +
        `<etsi:CertDigest>` +
        `<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>` +
        `<ds:DigestValue>${certDigestSha1}</ds:DigestValue>` +
        `</etsi:CertDigest>` +
        `<etsi:IssuerSerial>` +
        `<ds:X509IssuerName>${this.escaparXml(issuerName)}</ds:X509IssuerName>` +
        `<ds:X509SerialNumber>${serialNumberDecimal}</ds:X509SerialNumber>` +
        `</etsi:IssuerSerial>` +
        `</etsi:Cert>` +
        `</etsi:SigningCertificate>` +
        `</etsi:SignedSignatureProperties>` +
        `<etsi:SignedDataObjectProperties>` +
        `<etsi:DataObjectFormat ObjectReference="#${referenceComprobanteId}">` +
        `<etsi:Description>contenido comprobante</etsi:Description>` +
        `<etsi:MimeType>text/xml</etsi:MimeType>` +
        `</etsi:DataObjectFormat>` +
        `</etsi:SignedDataObjectProperties>` +
        `</etsi:SignedProperties>`;

      const digestSignedProperties = this.sha1Base64(
        forge.util.encodeUtf8(signedPropertiesCanonica),
      );

      // 3. Construir KeyInfo y calcular su Digest
      const keyInfoCanonica =
        `<ds:KeyInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${certificateId}">\n` +
        `<ds:X509Data>\n` +
        `<ds:X509Certificate>\n${certBase64}\n</ds:X509Certificate>\n` +
        `</ds:X509Data>\n` +
        `<ds:KeyValue>\n` +
        `<ds:RSAKeyValue>\n` +
        `<ds:Modulus>\n${modulusBase64}\n</ds:Modulus>\n` +
        `<ds:Exponent>${exponentBase64}</ds:Exponent>\n` +
        `</ds:RSAKeyValue>\n` +
        `</ds:KeyValue>\n` +
        `</ds:KeyInfo>`;

      const digestKeyInfo = this.sha1Base64(forge.util.encodeUtf8(keyInfoCanonica));

      // 4. Construir SignedInfo en forma canónica C14N y firmarlo con RSA-SHA1
      const signedInfoCanonica =
        `<ds:SignedInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${signedInfoId}">\n` +
        `<ds:CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></ds:CanonicalizationMethod>\n` +
        `<ds:SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></ds:SignatureMethod>\n` +
        `<ds:Reference Id="${signedPropertiesRefId}" Type="http://uri.etsi.org/01903#SignedProperties" URI="#${signedPropertiesId}">\n` +
        `<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>\n` +
        `<ds:DigestValue>${digestSignedProperties}</ds:DigestValue>\n` +
        `</ds:Reference>\n` +
        `<ds:Reference URI="#${certificateId}">\n` +
        `<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>\n` +
        `<ds:DigestValue>${digestKeyInfo}</ds:DigestValue>\n` +
        `</ds:Reference>\n` +
        `<ds:Reference Id="${referenceComprobanteId}" URI="#comprobante">\n` +
        `<ds:Transforms>\n` +
        `<ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></ds:Transform>\n` +
        `</ds:Transforms>\n` +
        `<ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod>\n` +
        `<ds:DigestValue>${digestComprobante}</ds:DigestValue>\n` +
        `</ds:Reference>\n` +
        `</ds:SignedInfo>`;

      const md = forge.md.sha1.create();
      md.update(signedInfoCanonica, 'utf8');
      const firmaCruda = privateKey.sign(md);
      const signatureValueBase64 = this.formatearBase64(forge.util.encode64(firmaCruda));

      // 5. Ensamblar el bloque <ds:Signature> completo
      const bloqueSignature =
        `\n  <ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${signatureId}">` +
        `\n${signedInfoCanonica}` +
        `\n<ds:SignatureValue Id="${signatureValueId}">\n${signatureValueBase64}\n</ds:SignatureValue>` +
        `\n${keyInfoCanonica}` +
        `\n<ds:Object Id="${objectId}">` +
        `<etsi:QualifyingProperties Id="${qualifyingPropertiesId}" Target="#${signatureId}">` +
        `${signedPropertiesCanonica}` +
        `</etsi:QualifyingProperties>` +
        `</ds:Object>` +
        `\n  </ds:Signature>`;

      // Inyectar la firma justo antes de cerrar </factura>
      if (!xmlSinFirmar.includes('</factura>')) {
        throw new Error('El XML generado no contiene la etiqueta raíz </factura>.');
      }

      return xmlSinFirmar.replace('</factura>', `${bloqueSignature}\n</factura>`);
    } catch (error: any) {
      throw new InternalServerErrorException(
        `Error al firmar el comprobante electrónico con .p12: ${error.message}`,
      );
    }
  }

  private sha1Base64(binaryOrUtf8Bytes: string): string {
    const md = forge.md.sha1.create();
    md.update(binaryOrUtf8Bytes, 'raw');
    return forge.util.encode64(md.digest().getBytes());
  }

  private formatearBase64(base64: string): string {
    return base64.match(/.{1,76}/g)?.join('\n') || base64;
  }

  private obtenerIssuerDnRfc2253(cert: forge.pki.Certificate): string {
    // El SRI exige el DN del emisor en orden inverso (CN=..., OU=..., O=..., C=EC)
    const attrs = [...cert.issuer.attributes].reverse();
    return attrs
      .map((attr) => {
        const key = attr.shortName || attr.name || attr.type;
        const val = String(attr.value ?? '');
        return `${key}=${val}`;
      })
      .join(',');
  }

  private hexToDecimal(hexStr: string): string {
    const limpio = hexStr.replace(/^0+/, '') || '0';
    return BigInt(`0x${limpio}`).toString(10);
  }

  private bigIntToBytes(bigIntObj: any): string {
    let hex = bigIntObj.toString(16);
    if (hex.length % 2 !== 0) hex = '0' + hex;
    // Eliminar byte de signo 00 inicial si lo tuviera
    if (hex.startsWith('00') && hex.length > 2) {
      hex = hex.substring(2);
    }
    return forge.util.hexToBytes(hex);
  }

  private obtenerFechaIsoEcuador(fecha: Date): string {
    const partes = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Guayaquil',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(fecha);

    const get = (t: string) => partes.find((p) => p.type === t)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}-05:00`;
  }

  private escaparXml(texto: string): string {
    return texto
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
}