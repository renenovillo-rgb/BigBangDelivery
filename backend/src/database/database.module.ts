import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import * as path from 'path';
import { debeSincronizarEsquema } from './schema-sync';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const baseDir =
          typeof __dirname !== 'undefined'
            ? __dirname
            : path.resolve(process.cwd(), 'src/database');

        return {
          type: 'postgres',
          host: configService.get<string>('DB_HOST'),
          port: parseInt(configService.get<string>('DB_PORT', '5432'), 10),
          username: configService.get<string>('DB_USER'),
          password: configService.get<string>('DB_PASSWORD'),
          database: configService.get<string>('DB_NAME'),
          entities: [baseDir + '/../**/*.entity{.ts,.js}'],
          migrations: [baseDir + '/migrations/*{.ts,.js}'],
          // En producción las migraciones pendientes se aplican al arrancar.
          migrationsRun: configService.get<string>('NODE_ENV') === 'production',
          synchronize: debeSincronizarEsquema(
            configService.get<string>('NODE_ENV'),
            configService.get<string>('DB_SYNCHRONIZE'),
          ),
        };
      },
    }),
  ],
})
export class DatabaseModule {}