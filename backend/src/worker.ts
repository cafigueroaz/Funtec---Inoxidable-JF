import { loadWorkerConfig, type WorkerConfig } from './config/worker-env.js';
import { createLogger } from './lib/logger.js';
import { createBrevoMailer } from './lib/mailer.js';
import { createPrismaClient } from './lib/prisma.js';
import { startWorker } from './worker/loop.js';

let config: WorkerConfig;
try {
  config = loadWorkerConfig();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid worker configuration');
  process.exit(1);
}

const logger = createLogger(config.logLevel);
const prisma = createPrismaClient(config.databaseUrl);
const mailer = config.mail ? createBrevoMailer(config.mail, { timeoutMs: config.sendTimeoutMs }) : null;

const worker = startWorker({ prisma, logger, mailer, config, intervalMs: config.intervalMs });
logger.info(
  { env: config.nodeEnv, intervalSeconds: config.intervalMs / 1000, batchSize: config.batchSize, mailer: mailer ? 'brevo' : 'none' },
  'worker started',
);

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down: finishing the current batch');
  // Peor caso de un lote: todos sus envíos agotan el tiempo. Si aun así no termina, se sale: los avisos
  // que queden reclamados vencen solos y se recuperan.
  setTimeout(() => process.exit(1), config.batchSize * config.sendTimeoutMs + 5_000).unref();
  void worker
    .stop()
    .then(() => prisma.$disconnect())
    .finally(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
