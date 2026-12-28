import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Pago } from './entities/pago.entity';
import { PagosService } from './pagos.service';
import { PagosAdminController, PagosPublicoController } from './pagos.controller';
import { PROVEEDOR_PAGOS } from './proveedores/proveedor-pagos';
import { ProveedorSimulado } from './proveedores/proveedor-simulado';

@Module({
  imports: [TypeOrmModule.forFeature([Pago])],
  controllers: [PagosAdminController, PagosPublicoController],
  // Para usar un proveedor real, basta con cambiar useClass por su implementación.
  providers: [PagosService, { provide: PROVEEDOR_PAGOS, useClass: ProveedorSimulado }],
  exports: [PagosService],
})
export class PagosModule {}
