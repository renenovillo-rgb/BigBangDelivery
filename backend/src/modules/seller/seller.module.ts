import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PerfilVendedorEntity } from './entities/perfil-vendedor.entity';
import { ProductoEntity } from './entities/product.entity';
import { SolicitudPerfilEntity } from './entities/solicitud-perfil.entity';
import { SolicitudHistoriaEntity } from './entities/solicitud-historia.entity';
import { SellerController } from './controller/seller.controller';
import { SellerService } from './service/seller.service';
import { Tienda } from '../../entities/tienda.entity';
import { Categoria } from '../../entities/categoria.entity';
import { SuscripcionVendedor } from '../../entities/suscripcion-vendedor.entity';
import { PlanSuscripcion } from '../../entities/plan-suscripcion.entity';
import { LiquidacionComision } from '../../entities/liquidacion-comision.entity';
import { AdminPanelModule } from '../admin-panel/admin-panel.module';
import { SriModule } from './sri/sri.module';
import { PenalizacionVendedor } from '../../entities/penalizacion-vendedor.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PerfilVendedorEntity,
      ProductoEntity,
      SolicitudPerfilEntity,
      SolicitudHistoriaEntity,
      Tienda,
      Categoria,
      SuscripcionVendedor,
      PlanSuscripcion,
      LiquidacionComision,
      PenalizacionVendedor,
    ]),
    AdminPanelModule,
    SriModule,
  ],
  controllers: [SellerController],
  providers: [SellerService],
  exports: [SellerService, TypeOrmModule],
})
export class SellerModule {}
