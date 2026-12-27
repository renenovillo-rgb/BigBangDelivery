import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { EstadoSolicitud } from '../../seller/entities/solicitud-perfil.entity';

export class ModerarSolicitudPerfilDto {
  @IsNotEmpty()
  @IsEnum([EstadoSolicitud.APROBADA, EstadoSolicitud.RECHAZADA])
  estado: EstadoSolicitud.APROBADA | EstadoSolicitud.RECHAZADA;

  @IsOptional()
  @IsString()
  respuestaAdmin?: string;
}