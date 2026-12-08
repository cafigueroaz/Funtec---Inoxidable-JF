import express, { Router, type RequestHandler } from 'express';
import type { Config } from '../../config/env.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { createOriginCheck } from '../../middlewares/origin-check.js';
import { createRateLimit, LEADS_RATE_LIMIT, type RateLimitOptions } from '../../middlewares/rate-limit.js';
import { validate } from '../../middlewares/validate.js';
import { leadsController } from './leads.controller.js';
import { LeadInputSchema } from './leads.schemas.js';

/** Todas las respuestas de /leads (incluidos los errores) llevan `no-store`. */
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Tamaño máximo del cuerpo de POST /leads: 20 KB bastan. La API no recibe archivos. */
export const LEADS_BODY_LIMIT = '20kb';

export function leadsRouter(
  prisma: PrismaClient,
  config: Pick<Config, 'corsOrigins' | 'privacyPolicyVersion'>,
  rateLimit: RateLimitOptions = LEADS_RATE_LIMIT,
): Router {
  const router = Router();
  // Orden decidido: rate limit, revisión de Origin, express.json, validate.
  router.post(
    '/leads',
    noStore,
    createRateLimit(rateLimit),
    createOriginCheck(config.corsOrigins),
    express.json({ limit: LEADS_BODY_LIMIT }),
    validate({ body: LeadInputSchema }),
    leadsController(prisma, config).create,
  );
  return router;
}
