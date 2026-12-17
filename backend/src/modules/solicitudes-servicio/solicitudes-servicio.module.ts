import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SolicitudServicio } from '../../entities/solicitud-servicio.entity';
import { Tienda } from '../../entities/tienda.entity';
import { SolicitudesServicioService } from './solicitudes-servicio.service';
import {
  CompradorSolicitudesController,
  VendedorSolicitudesController,
} from './solicitudes-servicio.controller';

@Module({
  imports: [TypeOrmModule.forFeature([SolicitudServicio, Tienda])],
  controllers: [CompradorSolicitudesController, VendedorSolicitudesController],
  providers: [SolicitudesServicioService],
})
export class SolicitudesServicioModule {}
