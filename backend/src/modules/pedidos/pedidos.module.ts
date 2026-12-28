import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Pedido } from '../../entities/pedido.entity';
import { DetallePedido } from '../../entities/detalle-pedido.entity';
import { Tienda } from '../../entities/tienda.entity';
import { LiquidacionComision } from '../../entities/liquidacion-comision.entity';
import { SuscripcionVendedor } from '../../entities/suscripcion-vendedor.entity';
import { PlanSuscripcion } from '../../entities/plan-suscripcion.entity';
import { PedidosService } from './pedidos.service';
import { CompradorPedidosController, VendedorPedidosController } from './pedidos.controller';
import { SriModule } from '../seller/sri/sri.module';
import { PenalizacionVendedor } from '../../entities/penalizacion-vendedor.entity';
import { PagosModule } from '../pagos/pagos.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Pedido,
      DetallePedido,
      Tienda,
      LiquidacionComision,
      SuscripcionVendedor,
      PlanSuscripcion,
      PenalizacionVendedor,
    ]),
    SriModule,
    PagosModule,
  ],
  controllers: [CompradorPedidosController, VendedorPedidosController],
  providers: [PedidosService],
})
export class PedidosModule {}
