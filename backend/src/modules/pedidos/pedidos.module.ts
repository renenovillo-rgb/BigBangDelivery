import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Pedido } from '../../entities/pedido.entity';
import { DetallePedido } from '../../entities/detalle-pedido.entity';
import { Tienda } from '../../entities/tienda.entity';
import { PedidosService } from './pedidos.service';
import { CompradorPedidosController, VendedorPedidosController } from './pedidos.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Pedido, DetallePedido, Tienda])],
  controllers: [CompradorPedidosController, VendedorPedidosController],
  providers: [PedidosService],
})
export class PedidosModule {}
