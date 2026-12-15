import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { debeSincronizarEsquema } from './schema-sync';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

/** Usado por el CLI de TypeORM (migraciones) y por el seed. */
export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: debeSincronizarEsquema(process.env.NODE_ENV, process.env.DB_SYNCHRONIZE),
});