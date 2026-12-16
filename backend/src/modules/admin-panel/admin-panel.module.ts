import { Module } from '@nestjs/common';
import { AdminPanelController } from './admin-panel.controller';
import { AdminPanelService } from './admin-panel.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tienda } from '../../entities/tienda.entity';
import { HistoriaProducto } from '../../entities/historia-producto.entity';
import { Categoria } from '../../entities/categoria.entity';
import { Pedido } from '../../entities/pedido.entity';
import { SuscripcionVendedor } from '../../entities/suscripcion-vendedor.entity';
import { PlanSuscripcion } from '../../entities/plan-suscripcion.entity';
import { LiquidacionComision } from '../../entities/liquidacion-comision.entity';
import { User } from '../users/entities/user.entity';
import { ProductoEntity } from '../seller/entities/product.entity';
import { AuditoriaAdmin } from '../../entities/auditoria-admin.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Tienda,
      HistoriaProducto,
      Categoria,
      Pedido,
      SuscripcionVendedor,
      PlanSuscripcion,
      LiquidacionComision,
      User,
      ProductoEntity,
      AuditoriaAdmin,
    ]),
  ],
  controllers: [AdminPanelController],
  providers: [AdminPanelService],
})
export class AdminPanelModule {}
