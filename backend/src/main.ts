import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { UPLOAD_ROOT } from './me/profile.service';
import { AppModule } from './app.module';

async function bootstrap() {
  const secret = process.env.JWT_SECRET ?? '';
  if (secret.length < 32 || secret.startsWith('CHANGE_ME')) {
    throw new Error('JWT_SECRET ضعيف أو غير مضبوط. ضع نصاً عشوائياً طويلاً (32 حرفاً فأكثر) في ملف .env');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1); // خلف Nginx أو الاستضافة
  // الصور تُعرض من الواجهة (منفذ آخر)، فنسمح بتحميلها عبر الأصول
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.useBodyParser('json', { limit: '300kb' });
  app.useStaticAssets(UPLOAD_ROOT, { prefix: '/api/uploads/', maxAge: '1h' });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableCors({
    origin: (process.env.FRONTEND_URL ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  new Logger('Bootstrap').log(`الخادم يعمل على المنفذ ${port}`);
}
bootstrap();
