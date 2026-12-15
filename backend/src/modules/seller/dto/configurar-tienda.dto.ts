import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { IsIdentificacionEcuador } from '../../../common/validators/ecuador-id.validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Primer paso del vendedor tras registrarse: crea su perfil fiscal y su tienda,
 * que queda pendiente de aprobación del administrador.
 */
export class ConfigurarTiendaDto {
  @Transform(recortar)
  @IsString()
  @Length(2, 150, { message: 'El nombre comercial debe tener entre 2 y 150 caracteres.' })
  nombreComercial: string;

  /** RUC (13 dígitos) o cédula (10) con la que factura. */
  @Transform(recortar)
  @IsString()
  @IsNotEmpty({ message: 'El RUC o la cédula es obligatorio.' })
  @IsIdentificacionEcuador({ message: 'El RUC o la cédula no es válido.' })
  identificacionFiscal: string;

  @Transform(recortar)
  @IsString()
  @Length(5, 300, { message: 'La dirección del negocio debe tener entre 5 y 300 caracteres.' })
  direccionNegocio: string;

  /** Categoría principal de la tienda: una categoría activa de la tabla categorias. */
  @IsUUID('4', { message: 'Elige una categoría principal válida.' })
  categoriaPrincipalId: string;

  @Transform(recortar)
  @IsString()
  @Length(10, 1000, { message: 'La descripción debe tener entre 10 y 1000 caracteres.' })
  descripcion: string;

  /** Si se omite, se usa el teléfono de la cuenta. */
  @IsOptional()
  @Transform(recortar)
  @Matches(/^\+?\d{7,15}$/, { message: 'El teléfono debe tener entre 7 y 15 dígitos.' })
  telefono?: string;

  /** Si se omite, se usa el correo de la cuenta. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'El correo comercial no es válido.' })
  @MaxLength(100)
  emailContacto?: string;

  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(120)
  horarioAtencion?: string;

  @IsOptional()
  @IsBoolean()
  obligadoContabilidad?: boolean;

  @IsOptional()
  @IsBoolean()
  contribuyenteRimpe?: boolean;
}
