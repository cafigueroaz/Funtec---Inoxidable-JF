import type { RequestHandler } from 'express';
import { createApp } from './app.js';
import { loadConfig, type Config } from './config/env.js';
import { createLogger } from './lib/logger.js';
import { createPrismaClient } from './lib/prisma.js';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid configuration');
  process.exit(1);
}

const logger = createLogger(config.logLevel);
const prisma = createPrismaClient(config.databaseUrl);
// Documentación (Swagger): solo en desarrollo y solo si está activada. Se carga con import()
// dinámico para que, en producción, el módulo y sus librerías (dependencias de desarrollo) nunca se lean.
let docsHandler: RequestHandler | undefined;
if (config.swaggerEnabled && config.nodeEnv !== 'production') {
  const { createDocsHandler } = await import('./docs/index.js');
  docsHandler = createDocsHandler();
  logger.warn('Swagger activo en /api/v1/docs (solo desarrollo)');
}

const app = createApp(config, { logger, prisma, ...(docsHandler ? { docsHandler } : {}) });

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'API listening');
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  server.close((error) => {
    void prisma.$disconnect().finally(() => process.exit(error ? 1 : 0));
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
