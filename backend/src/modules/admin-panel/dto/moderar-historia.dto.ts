import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { EstadoHistoria } from '../../seller/entities/solicitud-historia.entity';

export class ModerarHistoriaDto {
  @IsNotEmpty()
  @IsEnum(['EN_REVISION', 'PUBLICADA', 'RECHAZADA'])
  estado: EstadoHistoria;

  @IsOptional()
  @IsString()
  observacionesAdmin?: string;
}
