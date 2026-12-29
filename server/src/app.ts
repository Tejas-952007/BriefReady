import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import analysisRoutes from './routes/analysisRoutes.js';

export function createApp() {
  const app = express();

  const allowedOrigins = env.CLIENT_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  );

  // Reject unsupported Content-Type on body-bearing API requests
  app.use('/api', (req, _res, next) => {
    if (
      (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') &&
      req.headers['content-length'] &&
      req.headers['content-length'] !== '0'
    ) {
      const ct = req.headers['content-type'] || '';
      if (!ct.toLowerCase().includes('application/json')) {
        next(
          Object.assign(new Error('Unsupported Content-Type. Use application/json.'), {
            statusCode: 415,
            code: 'UNSUPPORTED_MEDIA_TYPE',
          })
        );
        return;
      }
    }
    next();
  });

  // Enforce reasonable JSON payload size limit
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      status: dbReady ? 'ok' : 'degraded',
      database: dbReady ? 'connected' : 'disconnected',
    });
  });

  // Fail fast with 503 if MongoDB is disconnected during API calls
  app.use('/api/analyses', (_req, _res, next) => {
    if (mongoose.connection.readyState !== 1) {
      next(
        Object.assign(
          new Error('Database connection unavailable. Please ensure MongoDB is running.'),
          { statusCode: 503, code: 'DB_UNAVAILABLE' }
        )
      );
      return;
    }
    next();
  });

  app.use('/api/analyses', analysisRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
