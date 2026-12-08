import { rateLimit } from 'express-rate-limit';

export type RateLimitOptions = { windowMs: number; limit: number };

/** Límite general (decidido): 300 peticiones cada 15 minutos por IP. Fijo en el código. */
export const GENERAL_RATE_LIMIT: RateLimitOptions = { windowMs: 15 * 60 * 1000, limit: 300 };

/**
 * Límite de `POST /leads` (decidido): 15 por hora por IP. Es el último filtro, no el principal:
 * las IP móviles de Colombia se comparten entre muchas personas.
 */
export const LEADS_RATE_LIMIT: RateLimitOptions = { windowMs: 60 * 60 * 1000, limit: 15 };

/**
 * Cuenta por `req.ip`, que Express calcula con la configuración explícita de `trust proxy`.
 * Cada llamada crea su propio contador. Los 429 se registran con la ruta y sin la IP, para poder
 * ajustar el límite si bloquea a clientes reales.
 */
export function createRateLimit(options: RateLimitOptions = GENERAL_RATE_LIMIT) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      req.log?.warn({ route: req.originalUrl.split('?')[0], limit: options.limit }, 'rate limit exceeded');
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes. Intenta de nuevo más tarde.' },
      });
    },
  });
}
