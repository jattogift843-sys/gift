import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { config } from './config/index.js';
import api from './routes/index.js';
import { notFoundHandler, errorHandler } from './middleware/error.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  app.use((req, _res, next) => {
    req.log = () => console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
    if (config.env !== 'test') req.log();
    next();
  });

  // API responses must never be cached — balances, approvals etc. change often
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, service: 'mt5-smart-market', time: new Date().toISOString() }),
  );

  app.use('/api', api);

  // static frontend
  app.use(
    express.static(config.paths.public, {
      extensions: ['html'],
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.mp4')) res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    }),
  );

  // SPA-ish fallback for non-API GET routes -> serve the matching page or landing
  app.get(/^\/(?!api\/).*/, (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(config.paths.public, 'index.html'));
  });

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
