import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { User } from './modules/users/entities/user.entity';
import { SellerModule } from './modules/seller/seller.module';
import { SriModule } from './modules/seller/sri/sri.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USER || 'big_ban_user',
      password: process.env.DB_PASSWORD || 'big_ban_secure_password_2026',
      database: process.env.DB_NAME || 'big_ban_community_db',
      entities: [User],
      autoLoadEntities: true,
      synchronize: true, 
    }),
    AuthModule,
    SellerModule,
    SriModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
