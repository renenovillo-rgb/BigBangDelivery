import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export type DecisionModeracion = 'APROBAR' | 'RECHAZAR';

export class ModerarProductoDto {
  /**
   * APROBAR: publica un producto en revisión.
   * RECHAZAR: rechaza uno en revisión o retira uno ya publicado.
   */
  @IsIn(['APROBAR', 'RECHAZAR'], { message: 'La decisión debe ser APROBAR o RECHAZAR' })
  decision: DecisionModeracion;

  /** Obligatorio al rechazar o retirar (lo valida el servicio); el vendedor lo ve. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  motivo?: string;
}
