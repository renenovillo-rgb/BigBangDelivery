import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FacturaSriEntity } from './entities/factura-sri.entity';
import { SriKeyGeneratorService } from './services/sri-key-generator.service';
import { SriXmlBuilderService } from './services/sri-xml-builder.service';
import { SriXmlSignerService } from './services/sri-xml-signer.service';
import { SriSoapClientService } from './services/sri-soap-client.service';
import { SriService } from './services/sri.service';
import { SriController } from './controller/sri.controller';
import { PerfilVendedorEntity } from '../entities/perfil-vendedor.entity';

@Module({
  imports: [TypeOrmModule.forFeature([FacturaSriEntity, PerfilVendedorEntity])],
  controllers: [SriController],
  providers: [
    SriKeyGeneratorService,
    SriXmlBuilderService,
    SriXmlSignerService,
    SriSoapClientService,
    SriService,
  ],
  exports: [SriService],
})
export class SriModule {}