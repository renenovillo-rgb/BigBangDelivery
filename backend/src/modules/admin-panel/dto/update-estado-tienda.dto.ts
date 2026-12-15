import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { EstadoTienda } from '../../../entities/tienda.entity';

export class UpdateEstadoTiendaDto {
  @IsNotEmpty()
  @IsEnum(['pendiente', 'aprobado', 'suspendido'])
  estado: EstadoTienda;

  /** Obligatorio al suspender (lo valida el servicio); se guarda en la bitácora. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}
