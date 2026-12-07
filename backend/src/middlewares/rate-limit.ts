import { rateLimit } from 'express-rate-limit';

export type RateLimitOptions = { windowMs: number; limit: number };

/** Límite general (decidido): 300 peticiones cada 15 minutos por IP. Fijo en el código. */
export const GENERAL_RATE_LIMIT: RateLimitOptions = { windowMs: 15 * 60 * 1000, limit: 300 };

/** Cuenta por `req.ip`, que Express calcula con la configuración explícita de `trust proxy`. */
export function createRateLimit(options: RateLimitOptions = GENERAL_RATE_LIMIT) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' },
      });
    },
  });
}
