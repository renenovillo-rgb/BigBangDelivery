import * as dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(process.cwd(), '../.env') });

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { User } from '../src/modules/users/entities/user.entity';

const COMPRADOR_EMAIL = 'comprador.e2e@horizonte.org';

describe('Admin Security (e2e)', () => {
  let app: INestApplication | undefined;
  let dataSource: DataSource | undefined;
  let jwtService: JwtService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    dataSource = app.get(DataSource);
    jwtService = app.get(JwtService, { strict: false });
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.getRepository(User).delete({ email: COMPRADOR_EMAIL });
    }
    await app?.close();
  });

  it('/api/auth/registro (POST) - should prevent registering with admin role', async () => {
    const response = await request(app!.getHttpServer())
      .post('/api/auth/registro')
      .send({
        numeroCedula: '0102030400',
        nombres: 'Admin',
        apellidos: 'Test',
        email: 'admin.test@horizonte.org',
        telefono: '0999999999',
        password: 'Password123!',
        rol: 'administrador',
        aceptaPrivacidad: true,
      });

    expect(response.status).toBe(400);
  });

  it('/api/admin/users (GET) - should return 401 without token', async () => {
    const response = await request(app!.getHttpServer()).get('/api/admin/users');
    expect(response.status).toBe(401);
  });

  it('/api/admin/users (GET) - should return 403 with comprador token', async () => {
    const repo = dataSource!.getRepository(User);
    let comprador = await repo.findOneBy({ email: COMPRADOR_EMAIL });

    if (!comprador) {
      const registro = await request(app!.getHttpServer())
        .post('/api/auth/registro')
        .send({
          numeroCedula: '1710034065',
          nombres: 'Comprador',
          apellidos: 'E2E',
          email: COMPRADOR_EMAIL,
          telefono: '0988888888',
          password: 'Password123!',
          rol: 'comprador',
          aceptaPrivacidad: true,
        });
      expect(registro.status).toBe(201);
      comprador = await repo.findOneBy({ email: COMPRADOR_EMAIL });
    }

    expect(comprador).not.toBeNull();

    const token = jwtService.sign({
      sub: comprador!.id,
      email: comprador!.email,
      rol: 'comprador',
    });

    const response = await request(app!.getHttpServer())
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
  });
});