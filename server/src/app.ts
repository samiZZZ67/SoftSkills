import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { checkDatabaseHealth } from './db/connection.js';
import { hasAnyConfiguredKey } from './db/geminiKeyRepo.js';
import { aiChatRouter } from './routes/aiChat.js';
import { coursesRouter } from './routes/courses.js';
import { geminiKeysRouter } from './routes/geminiKeys.js';
import { internalCronRouter } from './routes/internalCron.js';
import { lessonsRouter } from './routes/lessons.js';
import { telegramRouter } from './routes/telegram.js';
import { getStorage } from './storage/cloudinaryStorage.js';

function isOriginAllowed(origin: string | undefined): boolean {
  // Allow server-to-server requests (GitHub Actions, curl, health probes) without Origin header
  if (!origin) return true;

  const normalized = origin.trim().replace(/\/+$/, '');
  if (env.corsAllowedOrigins.length > 0) {
    return env.corsAllowedOrigins.includes(normalized);
  }

  if (env.nodeEnv !== 'production') {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized);
  }

  return false;
}

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origin not allowed by CORS: ${origin}`));
        }
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Cron-Secret'],
    })
  );

  app.use(express.json({ limit: '5mb' }));

  const handleHealth = async (
    _req: express.Request,
    res: express.Response
  ) => {
    const [dbOk, geminiOk] = await Promise.all([
      checkDatabaseHealth(),
      hasAnyConfiguredKey(),
    ]);
    const status = dbOk ? 200 : 503;
    res.status(status).json({
      ok: dbOk,
      database: dbOk ? 'connected' : 'unreachable',
      cloudinaryConfigured: getStorage().isConfigured(),
      geminiConfigured: geminiOk,
      geminiModel: env.geminiModel,
      telegramConfigured: Boolean(env.telegramBotToken),
      defaultTimezone: env.defaultTimezone,
    });
  };

  app.get('/health', handleHealth);
  app.get('/api/health', handleHealth);

  app.use('/api/courses', coursesRouter);
  app.use('/api/lessons', lessonsRouter);
  app.use('/api/telegram', telegramRouter);
  app.use('/api/gemini-keys', geminiKeysRouter);
  app.use('/api/ai', aiChatRouter);
  app.use('/api/internal/cron', internalCronRouter);

  // Optional static client serving only when explicitly enabled for single-process local runs
  if (process.env.SERVE_STATIC_CLIENT === 'true') {
    const clientDist = path.join(env.rootDir, 'client', 'dist');
    if (fs.existsSync(clientDist)) {
      app.use(express.static(clientDist));
      app.get('/{*splat}', (req, res, next) => {
        if (req.path.startsWith('/api/') || req.path === '/health') {
          next();
          return;
        }
        res.sendFile(path.join(clientDist, 'index.html'));
      });
    }
  }

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const message = err instanceof Error ? err.message : 'Internal server error';
      const statusCode = message.startsWith('Origin not allowed by CORS')
        ? 403
        : 500;
      res.status(statusCode).json({ error: message });
    }
  );

  return app;
}
