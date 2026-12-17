import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { origenesPermitidos } from './cors-origins';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  if (!process.env.JWT_SECRET) {
    throw new Error(
      'JWT_SECRET no está definido en las variables de entorno. Imposible arrancar el servidor.',
    );
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Permite recibir la foto comprimida de evidencia de entrega (máx. 400 KB en Base64)
  app.useBodyParser('json', { limit: '1mb' });

  app.setGlobalPrefix('api');

  // Detrás del proxy de Render, la IP real del usuario llega en X-Forwarded-For.
  // Sin esto, el límite de intentos de login sería compartido por todos.
  const proxies = process.env.TRUST_PROXY ?? (process.env.NODE_ENV === 'production' ? '1' : '0');
  if (proxies !== '0') app.set('trust proxy', Number(proxies) || proxies);

  app.enableCors({
    origin: origenesPermitidos(process.env.FRONTEND_URL),
    credentials: true,
  });

  // Habilita la validación global automática para todos los DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();