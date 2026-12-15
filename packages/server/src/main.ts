import 'reflect-metadata';
import dotenv from 'dotenv';
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { VadiApplication } from '@vadi/core';
import { ProxyWeaver } from '@vadi/aop';
import { setupSwagger, DocumentBuilder, SwaggerGenerator } from '@vadi/swagger';
import { MongoModule } from '@vadi/mongodb';
import { AppModule } from './app.module.js';

dotenv.config({
  path: ['.env.local', '.env', 'packages/server/.env.local', 'packages/server/.env'],
});

const port = Number(process.env.PORT) || 3200;
const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const mongoDb = process.env.MONGODB_DB_NAME || 'zevmap';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:5175,http://localhost:3200').split(',');

VadiApplication.registerGlobalModule(
  MongoModule.forRoot({ uri: mongoUri, dbName: mongoDb }),
);

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const origin = (req.headers['origin'] as string) || '';
  const normalizedAllowed = ALLOWED_ORIGINS.map((o) => o.trim().replace(/\/$/, ''));
  const normalizedOrigin = origin.trim().replace(/\/$/, '');
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin);
  const allowedOrigin =
    !normalizedOrigin || normalizedAllowed.includes(normalizedOrigin) || isLocalhost
      ? origin || '*'
      : normalizedAllowed[0] || '*';

  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With,Accept,Origin');
  res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }
  return false;
}

process.on('unhandledRejection', (reason: any) => {
  console.error('[ZEVMAP RESILIENCE] Unhandled Rejection:', reason);
});

async function bootstrap() {
  try {
    const app = await VadiApplication.create(AppModule, {
      aop: new ProxyWeaver(),
    });

    const uploadsDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    app.useStatic('/uploads', uploadsDir);

    const swaggerConfig = new DocumentBuilder()
      .setTitle('ZEVMAP API (zevmap.com)')
      .setDescription('일본 EV 충전소 지도 · 충전기 하드웨어 궁합 DB · 전비 노트 · 전력사 요금제 중개 통합 API')
      .setVersion('1.0.0')
      .addTag('auth', '인증 및 프로필')
      .addTag('stations', '충전소 지도 · 폴리곤 존 · 현장 제보')
      .addTag('catalog', '일본 충전기 32종 · EV 13종 · 호환성 매트릭스')
      .addTag('energy', '전비 계산기 · EV 전력 플랜 중개 · 보조금')
      .addTag('garage', '마이 개러지 · 충전 카드 · 전비 노트 · Templyze 리포트')
      .addTag('community', '오너 라운지 · 현장 속보 · Q&A · 공지')
      .addTag('admin', '크라우드소싱 검수 · 동적 폼 빌더 · RBAC')
      .addBearerAuth()
      .build();

    const document = new SwaggerGenerator().createDocument(app, swaggerConfig);
    setupSwagger(app, document, '/api-docs');

    const internalServer = app.getHttpServer();
    if (internalServer) {
      const originalListeners = internalServer.listeners('request') as Function[];
      internalServer.removeAllListeners('request');

      internalServer.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
        if (setCorsHeaders(req, res)) return;

        const reqPath = (req.url || '').split('?')[0];
        if (reqPath === '/api-docs-json' || reqPath === '/api-docs.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.writeHead(200);
          res.end(JSON.stringify(document, null, 2));
          return;
        }

        for (const listener of originalListeners) {
          try {
            const ret = listener(req, res);
            if (ret && typeof ret.catch === 'function') {
              ret.catch((err: any) => {
                console.error(`[ERROR] ${req.method} ${req.url}:`, err);
                if (!res.headersSent) {
                  res.writeHead(err.status || err.statusCode || 500, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ error: err.message || 'Internal Server Error' }));
                }
              });
            }
          } catch (err: any) {
            console.error(`[ERROR] ${req.method} ${req.url}:`, err);
            if (!res.headersSent) {
              res.writeHead(err.status || err.statusCode || 500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: err.message || 'Internal Server Error' }));
            }
          }
        }
      });
    }

    await app.listen(port, () => {
      console.log(`⚡ ZEVMAP VADI 서버 기동: http://localhost:${port}`);
      console.log(`📖 Swagger UI: http://localhost:${port}/api-docs`);
      console.log(`🗄️  MongoDB DB: ${mongoDb}`);
    });
  } catch (err) {
    console.error('❌ ZEVMAP 서버 기동 실패:', err);
    process.exit(1);
  }
}

bootstrap();
