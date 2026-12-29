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
import { SolicitudHistoriaEntity } from '../seller/entities/solicitud-historia.entity';
import { PerfilVendedorEntity } from '../seller/entities/perfil-vendedor.entity';
import { SolicitudPerfilEntity } from '../seller/entities/solicitud-perfil.entity';
import { SriModule } from '../seller/sri/sri.module';
import { PagosModule } from '../pagos/pagos.module';
import { PenalizacionVendedor } from '../../entities/penalizacion-vendedor.entity';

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
      SolicitudHistoriaEntity,
      SolicitudPerfilEntity,
      PerfilVendedorEntity,
      PenalizacionVendedor,
    ]),
    SriModule,
    PagosModule,
  ],
  controllers: [AdminPanelController],
  providers: [AdminPanelService],
  exports: [AdminPanelService],
})
export class AdminPanelModule {}
