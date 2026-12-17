import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import * as path from 'path';
import { debeSincronizarEsquema } from './schema-sync';
import { opcionesConexion } from './conexion';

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
          ...opcionesConexion({
            DB_URL: configService.get<string>('DB_URL'),
            DB_SSL: configService.get<string>('DB_SSL'),
            DB_HOST: configService.get<string>('DB_HOST'),
            DB_PORT: configService.get<string>('DB_PORT'),
            DB_USER: configService.get<string>('DB_USER'),
            DB_PASSWORD: configService.get<string>('DB_PASSWORD'),
            DB_NAME: configService.get<string>('DB_NAME'),
          }),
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