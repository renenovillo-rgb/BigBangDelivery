import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { debeSincronizarEsquema } from './schema-sync';
import { opcionesConexion } from './conexion';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

/** Usado por el CLI de TypeORM (migraciones) y por el seed. */
export const AppDataSource = new DataSource({
  type: 'postgres',
  ...opcionesConexion(process.env),
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: debeSincronizarEsquema(process.env.NODE_ENV, process.env.DB_SYNCHRONIZE),
});