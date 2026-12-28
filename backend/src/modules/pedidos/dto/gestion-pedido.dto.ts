import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  Max,
  Min,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const MAX_EVIDENCIA_BYTES = 400 * 1024; // 400 KB
const HTTP_URL_RE = /^https?:\/\/\S+$/i;
const DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;

function esEvidenciaValida(valor: unknown): boolean {
  if (typeof valor !== 'string' || valor.length === 0) return false;
  if (HTTP_URL_RE.test(valor)) {
    return valor.length <= 2048;
  }
  const match = DATA_IMAGE_RE.exec(valor);
  if (!match) return false;
  const base64Payload = match[2];
  const padding = base64Payload.endsWith('==') ? 2 : base64Payload.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((base64Payload.length * 3) / 4) - padding;
  return decodedBytes > 0 && decodedBytes <= MAX_EVIDENCIA_BYTES;
}

function IsEvidenciaEntrega(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isEvidenciaEntrega',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return esEvidenciaValida(value);
        },
        defaultMessage(_args: ValidationArguments) {
          return 'La evidencia de entrega debe ser una URL http(s) o una imagen comprimida (data:image/) de máximo 400 KB.';
        },
      },
    });
  };
}

/** El vendedor avanza el pedido un paso: se envía el estado destino, nota opcional y evidencia al completar. */
export class AvanzarPedidoDto {
  @IsIn(['CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'COMPLETADO'], { message: 'Estado no válido.' })
  estado: 'CONFIRMADO' | 'EN_PREPARACION' | 'LISTO' | 'COMPLETADO';

  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(500, { message: 'La nota operativa puede tener hasta 500 caracteres.' })
  nota?: string;

  @IsOptional()
  @Transform(recortar)
  @IsString()
  @IsEvidenciaEntrega()
  evidenciaUrl?: string;

  /** Efectivo o transferencia: monto que el vendedor cobró al entregar (diagrama 3.2). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El monto cobrado no es válido.' })
  @Min(0, { message: 'El monto cobrado no puede ser negativo.' })
  @Max(100000)
  montoCobrado?: number;
}

/** El vendedor debe explicar al comprador por qué cancela. */
export class CancelarPedidoVendedorDto {
  @Transform(recortar)
  @IsString()
  @Length(5, 500, { message: 'Explica el motivo de la cancelación (entre 5 y 500 caracteres).' })
  motivo: string;
}

/** El comprador puede cancelar mientras el vendedor no lo confirme; el motivo es opcional. */
export class CancelarPedidoCompradorDto {
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(500)
  motivo?: string;
}
