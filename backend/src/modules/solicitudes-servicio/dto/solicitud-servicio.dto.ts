import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PLAZOS_SERVICIO, type PlazoServicio } from '../../../entities/solicitud-servicio.entity';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** El comprador pide un servicio. Nombre y correo se toman de su cuenta. */
export class CrearSolicitudServicioDto {
  @IsUUID('4', { message: 'Servicio no válido.' })
  servicioId: string;

  @IsIn(PLAZOS_SERVICIO, { message: 'Indica cuándo necesitas el servicio.' })
  plazo: PlazoServicio;

  @Transform(recortar)
  @IsString()
  @Length(10, 1000, { message: 'Cuéntale al prestador qué necesitas (entre 10 y 1000 caracteres).' })
  detalle: string;

  @Transform(recortar)
  @Matches(/^\+?\d{7,15}$/, { message: 'El teléfono debe tener entre 7 y 15 dígitos.' })
  telefono: string;

  /** Obligatoria en servicios a domicilio; se valida en el servicio según la modalidad. */
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(300, { message: 'La dirección puede tener hasta 300 caracteres.' })
  direccion?: string;
}

export class CancelarSolicitudCompradorDto {
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(500, { message: 'El motivo puede tener hasta 500 caracteres.' })
  motivo?: string;
}

export class AceptarSolicitudDto {
  /** Precio final propuesto, sin IVA. Si no se envía, rige la tarifa publicada. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El precio debe tener máximo 2 decimales.' })
  @Min(0.01, { message: 'El precio debe ser mayor a 0.' })
  @Max(99999999.99, { message: 'El precio es demasiado alto.' })
  precioAcordado?: number;

  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(500, { message: 'El mensaje puede tener hasta 500 caracteres.' })
  mensaje?: string;
}

/** Rechazar una solicitud o cancelar una ya aceptada: el comprador verá el motivo. */
export class MotivoVendedorDto {
  @Transform(recortar)
  @IsString()
  @Length(5, 500, { message: 'Indica un motivo de entre 5 y 500 caracteres.' })
  motivo: string;
}
