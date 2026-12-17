import { IsBoolean } from 'class-validator';

/** Abre o cierra la tienda para pedidos y solicitudes nuevas. */
export class CambiarAperturaDto {
  @IsBoolean({ message: 'Indica si la tienda está abierta (true) o cerrada (false).' })
  abierta: boolean;
}
