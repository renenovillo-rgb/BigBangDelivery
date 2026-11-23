import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { AdminPanelModule } from './modules/admin-panel/admin-panel.module';
import { SellerModule } from './modules/seller/seller.module';
import { SriModule } from './modules/seller/sri/sri.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    AuthModule,
    AdminPanelModule,
    SellerModule,
    SriModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}