import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

// قراءة .env من المجلد الرئيسي للمشروع
dotenv.config({ path: resolve(__dirname, '../../.env') });

async function bootstrap() {
  // rawBody: true عشان نقدر نتحقق من توقيع Meta X-Hub-Signature-256
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableCors({ origin: true, credentials: true });

  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`[API] WhatsApp & Web AI Support Hub running on http://localhost:${port}`);
  console.log(`[API] Health check: http://localhost:${port}/health`);
}

bootstrap();
