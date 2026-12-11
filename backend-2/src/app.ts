import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { config } from './config/env.js';
import { csrfProtection } from './middleware/csrfProtection.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/logging.js';
import { globalApiLimiter } from './middleware/rateLimiters.js';
import { apiV1Router } from './routes/index.js';

export function createApp(): Express {
  const app = express();

  // 1. HTTP Security Headers
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // 2. CORS Configuration
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin '${origin}' not allowed by CORS policy`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'X-CSRF-Token'],
    })
  );

  // 2. Request Parsers
  app.use(express.json({ limit: '500kb' }));
  app.use(express.urlencoded({ extended: true, limit: '500kb' }));
  app.use(cookieParser());

  // 3. Structured Request Logging
  app.use(requestLogger);

  // 4. Root Welcome & Metadata Endpoint
  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      message: `Welcome to ${config.projectName}`,
      version: config.version,
      environment: config.env,
      status: 'running',
      api_prefix: config.apiPrefix,
    });
  });

  // 5. Global API Rate Limiter & Blended CSRF Protection
  app.use('/api', globalApiLimiter);
  app.use(config.apiPrefix, csrfProtection);

  // 6. Versioned API Router
  app.use(config.apiPrefix, apiV1Router);

  // 7. 404 Handler for Unmatched Routes
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Endpoint '${req.method} ${req.originalUrl}' does not exist`,
      },
      detail: `Endpoint '${req.method} ${req.originalUrl}' does not exist`,
    });
  });

  // 8. Centralized Error Handler
  app.use(errorHandler);

  return app;
}
