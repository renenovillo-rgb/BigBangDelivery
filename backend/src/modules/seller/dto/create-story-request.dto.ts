import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateStoryRequestDto {
  @IsUUID('4', { message: 'El ID del producto debe ser un UUID válido.' })
  productoId: string;

  @IsString()
  @IsNotEmpty({ message: 'La historia del producto es obligatoria.' })
  @MinLength(30, { message: 'La narrativa debe tener al menos 30 caracteres.' })
  @MaxLength(2000, { message: 'La narrativa no puede exceder los 2000 caracteres.' })
  historiaPropuesta: string;

  @IsOptional()
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'El enlace multimedia debe usar http:// o https://' },
  )
  @MaxLength(500)
  mediaUrl?: string;
}