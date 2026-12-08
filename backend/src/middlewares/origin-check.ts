import type { RequestHandler } from 'express';
import { HttpError } from '../lib/http-error.js';

/**
 * `POST /leads` rechaza con 403 las peticiones cuyo `Origin` venga y no esté en la lista blanca.
 * CORS solo protege a los navegadores: una petición sin `Origin` (curl, un bot) sigue pasando por
 * el rate limit, el honeypot, los duplicados y la validación.
 */
export function createOriginCheck(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    const origin = req.get('origin');
    if (origin !== undefined && !allowed.has(origin)) {
      next(new HttpError(403, 'FORBIDDEN_ORIGIN', 'Origen no permitido'));
      return;
    }
    next();
  };
}
