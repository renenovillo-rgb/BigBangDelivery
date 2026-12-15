import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsEnum,
  IsOptional,
  IsUrl,
  Min,
  Max,
  MaxLength,
  IsPositive,
  IsDateString,
  IsInt,
  ValidateIf,
  IsIn,
  IsBoolean,
} from 'class-validator';
import { TipoItem, ModalidadServicio } from '../entities/product.entity';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty({ message: 'El nombre del producto o servicio es obligatorio.' })
  @MaxLength(150, { message: 'El nombre no puede superar los 150 caracteres.' })
  nombre: string;

  @IsString()
  @IsNotEmpty({ message: 'La descripción es obligatoria.' })
  @MaxLength(1000, { message: 'La descripción no puede superar los 1000 caracteres.' })
  descripcion: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El precio debe tener máximo 2 decimales.' })
  @IsPositive({ message: 'El precio debe ser mayor a 0.' })
  @Max(999999.99)
  precio: number;

  @IsOptional()
  @IsInt({ message: 'La tarifa de IVA debe ser un número entero (0 o 15).' })
  @IsIn([0, 15], {
    message: 'La tarifa de IVA solo puede ser 0 (bienes exentos Art. 55 LRTI) o 15.',
  })
  tarifaIva?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  categoriaId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  categoriaNombre?: string;

  @IsEnum(TipoItem, {
    message: 'El tipo debe ser PERECIBLE, NO_PERECIBLE o SERVICIO.',
  })
  tipo: TipoItem;

  // --- Validaciones para productos físicos (PERECIBLE y NO_PERECIBLE) ---
  @ValidateIf((o) => o.tipo !== TipoItem.SERVICIO)
  @IsInt({ message: 'El stock debe ser un número entero.' })
  @Min(0, { message: 'El stock no puede ser negativo.' })
  stock?: number;

  @ValidateIf((o) => o.tipo !== TipoItem.SERVICIO)
  @IsString()
  @IsNotEmpty({ message: 'La unidad de medida es obligatoria para productos.' })
  @MaxLength(50)
  unidadMedida?: string;

  // --- Validaciones exclusivas para PERECIBLE ---
  @ValidateIf((o) => o.tipo === TipoItem.PERECIBLE)
  @IsDateString({}, { message: 'La fecha de caducidad debe tener formato ISO (YYYY-MM-DD).' })
  fechaCaducidad?: string;

  @ValidateIf((o) => o.tipo === TipoItem.PERECIBLE)
  @IsString()
  @IsNotEmpty({ message: 'Las condiciones de almacenamiento son obligatorias para perecibles.' })
  @MaxLength(300)
  condicionesAlmacenamiento?: string;

  // --- Validaciones exclusivas para SERVICIO ---
  @ValidateIf((o) => o.tipo === TipoItem.SERVICIO)
  @IsString()
  @IsNotEmpty({ message: 'La duración del servicio es obligatoria.' })
  @MaxLength(50)
  duracionServicio?: string;

  @ValidateIf((o) => o.tipo === TipoItem.SERVICIO)
  @IsEnum(ModalidadServicio, {
    message: 'La modalidad debe ser PRESENCIAL, A_DOMICILIO o VIRTUAL.',
  })
  modalidadServicio?: ModalidadServicio;

  @ValidateIf((o) => o.tipo === TipoItem.SERVICIO)
  @IsInt()
  @Min(1, { message: 'Debe ofrecer al menos 1 cupo diario.' })
  cuposDiarios?: number;

  // --- Seguridad en URLs: solo protocolos http/https (previene XSS con javascript:) ---
  @IsOptional()
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'La URL de la imagen debe iniciar con http:// o https://' },
  )
  @MaxLength(500)
  imagenUrl?: string;

  /**
   * true: se guarda como BORRADOR (no lo revisa nadie ni se publica).
   * false u omitido: se envía a revisión del administrador.
   */
  @IsOptional()
  @IsBoolean()
  borrador?: boolean;
}