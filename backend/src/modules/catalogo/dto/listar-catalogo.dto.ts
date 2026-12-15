import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

/** Filtros del catálogo público. Todos opcionales. */
export class ListarCatalogoDto {
  /** productos = perecibles y no perecibles; servicios = solo servicios. */
  @IsOptional()
  @IsIn(['productos', 'servicios'], { message: 'tipo debe ser "productos" o "servicios".' })
  tipo?: 'productos' | 'servicios';

  @IsOptional()
  @IsUUID('4', { message: 'categoriaId no es válido.' })
  categoriaId?: string;

  /** Búsqueda por nombre del producto o de la tienda. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  /** Productos de una sola tienda (página de la tienda). */
  @IsOptional()
  @IsUUID('4', { message: 'tiendaId no es válido.' })
  tiendaId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
