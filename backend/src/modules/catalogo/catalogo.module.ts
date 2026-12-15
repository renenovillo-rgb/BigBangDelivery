import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Categoria } from '../../entities/categoria.entity';
import { ProductoEntity } from '../seller/entities/product.entity';
import { CatalogoController } from './catalogo.controller';
import { CatalogoService } from './catalogo.service';

@Module({
  imports: [TypeOrmModule.forFeature([Categoria, ProductoEntity])],
  controllers: [CatalogoController],
  providers: [CatalogoService],
})
export class CatalogoModule {}
