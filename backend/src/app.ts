import cors from 'cors';
import express, { Router, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Config } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createPrismaClient, type PrismaClient } from './lib/prisma.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { createRateLimit, type RateLimitOptions } from './middlewares/rate-limit.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { galleryRouter } from './modules/gallery/gallery.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { leadsRouter } from './modules/leads/leads.routes.js';
import { productsRouter } from './modules/products/products.routes.js';
import { servicesRouter } from './modules/services/services.routes.js';

export type AppOptions = {
  logger?: Logger;
  /** Solo para pruebas; en producción rige GENERAL_RATE_LIMIT. */
  rateLimit?: RateLimitOptions;
  /** Solo para pruebas; en producción rige LEADS_RATE_LIMIT (15 por hora por IP). */
  leadsRateLimit?: RateLimitOptions;
  /** Cliente de Prisma (usuario funtec_app). Si no se da, se crea uno que no se conecta hasta la primera consulta. */
  prisma?: PrismaClient;
  /**
   * Documentación (Swagger). Solo la entrega server.ts en desarrollo, cargada con import() dinámico:
   * en producción ni existe el módulo cargado ni se acepta (createApp lanza si se intenta).
   */
  docsHandler?: RequestHandler;
};

export const DOCS_PATH = '/api/v1/docs';

/** Arma la app sin `listen` (la usan las pruebas). server.ts es quien arranca el puerto. */
export function createApp(config: Config, options: AppOptions = {}) {
  if (options.docsHandler && config.nodeEnv === 'production') {
    throw new Error('La documentación (Swagger) no puede montarse con NODE_ENV=production');
  }
  const logger = options.logger ?? createLogger(config.logLevel);
  const prisma = options.prisma ?? createPrismaClient(config.databaseUrl);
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
  // La documentación (solo desarrollo) lleva su propia CSP: Swagger UI necesita scripts propios.
  if (options.docsHandler) app.use(DOCS_PATH, options.docsHandler);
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
  v1.use(productsRouter(prisma));
  v1.use(categoriesRouter(prisma));
  v1.use(servicesRouter(prisma));
  v1.use(galleryRouter(prisma));
  v1.use(leadsRouter(prisma, config, options.leadsRateLimit));
  app.use('/api/v1', v1);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
