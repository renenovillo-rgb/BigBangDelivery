import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** El vendedor avanza el pedido un paso: se envía el estado al que debe pasar. */
export class AvanzarPedidoDto {
  @IsIn(['CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'COMPLETADO'], { message: 'Estado no válido.' })
  estado: 'CONFIRMADO' | 'EN_PREPARACION' | 'LISTO' | 'COMPLETADO';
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
