import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/authRoutes.js';
import { kioskRouter } from './routes/kioskRoutes.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN }));
  app.use(express.json({ limit: '64kb' }));

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      data: {
        service: 'rfti-backend-hce-service',
        status: 'ok',
        endpoints: [
          'GET /health',
          'POST /api/auth/login',
          'POST /api/auth/staff-activate',
          'GET /api/auth/my-badge',
          'POST /api/kiosk/scan'
        ]
      },
      error: null
    });
  });

  app.get('/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok' }, error: null });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/kiosk', kioskRouter);

  app.use(errorHandler);
  return app;
}
