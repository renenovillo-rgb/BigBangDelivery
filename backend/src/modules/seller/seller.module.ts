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

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PerfilVendedorEntity,
      ProductoEntity,
      SolicitudPerfilEntity,
      SolicitudHistoriaEntity,
      Tienda,
      Categoria,
    ]),
  ],
  controllers: [SellerController],
  providers: [SellerService],
  exports: [SellerService, TypeOrmModule], // Exportado para que el módulo SRI pueda consultar el perfil fiscal del vendedor
})
export class SellerModule {}