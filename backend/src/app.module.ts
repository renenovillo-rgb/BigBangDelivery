import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { AdminPanelModule } from './modules/admin-panel/admin-panel.module';
import { SellerModule } from './modules/seller/seller.module';
import { SriModule } from './modules/seller/sri/sri.module';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { PedidosModule } from './modules/pedidos/pedidos.module';
import { SolicitudesServicioModule } from './modules/solicitudes-servicio/solicitudes-servicio.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    // Límite general por IP; las rutas de autenticación tienen uno más estricto (ver AuthController).
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
      errorMessage: 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
    }),
    DatabaseModule,
    AuthModule,
    AdminPanelModule,
    SellerModule,
    SriModule,
    CatalogoModule,
    PedidosModule,
    SolicitudesServicioModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}