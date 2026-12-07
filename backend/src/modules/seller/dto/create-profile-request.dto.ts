import { IsIn, IsNotEmpty, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { IsIdentificacionEcuador } from '../validators/ecuador-id.validator';

const CAMPOS_PERMITIDOS = [
  'telefono',
  'email',
  'identificacionFiscal',
  'direccionNegocio',
  'nombreComercial',
] as const;

export type CampoModificablePerfil = (typeof CAMPOS_PERMITIDOS)[number];

export class CreateProfileRequestDto {
  @IsIn(CAMPOS_PERMITIDOS, {
    message: 'El campo seleccionado no es válido para solicitud de modificación.',
  })
  campoAModificar: CampoModificablePerfil;

  @IsString()
  @IsNotEmpty({ message: 'El nuevo valor es obligatorio.' })
  @MaxLength(250, { message: 'El nuevo valor no puede superar los 250 caracteres.' })
  @ValidateIf((o) => o.campoAModificar === 'identificacionFiscal')
  @IsIdentificacionEcuador(undefined, {
    message: 'La identificación fiscal debe ser una Cédula (10 dígitos) o RUC (13 dígitos) ecuatoriano válido.',
  })
  nuevoValor: string;

  @IsString()
  @IsNotEmpty({ message: 'La justificación es obligatoria.' })
  @MinLength(10, { message: 'La justificación debe tener al menos 10 caracteres.' })
  @MaxLength(500, { message: 'La justificación no puede superar los 500 caracteres.' })
  justificacion: string;
}