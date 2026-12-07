import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Config } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { createRateLimit, type RateLimitOptions } from './middlewares/rate-limit.js';
import { healthRouter } from './modules/health/health.routes.js';

export type AppOptions = {
  logger?: Logger;
  /** Solo para pruebas; en producción rige GENERAL_RATE_LIMIT. */
  rateLimit?: RateLimitOptions;
};

/** Arma la app sin `listen` (la usan las pruebas). server.ts es quien arranca el puerto. */
export function createApp(config: Config, options: AppOptions = {}) {
  const logger = options.logger ?? createLogger(config.logLevel);
  const app = express();

  app.disable('x-powered-by');
  // Número exacto de proxies delante de la API; nunca `true`.
  app.set('trust proxy', config.trustProxy);

  app.use(
    pinoHttp({
      logger,
      // El id lo genera el servidor: no se confía en uno enviado por el cliente.
      genReqId: () => randomUUID(),
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url?.split('?')[0],
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigins,
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type'],
      credentials: false,
    }),
  );
  app.use(createRateLimit(options.rateLimit));

  const v1 = Router();
  v1.use(healthRouter);
  app.use('/api/v1', v1);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
