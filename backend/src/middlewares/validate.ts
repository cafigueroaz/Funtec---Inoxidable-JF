import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

export type Validated = { body?: unknown; query?: unknown; params?: unknown };

/**
 * Valida body, query y params con Zod y deja el resultado en `res.locals.validated`.
 * En Express 5 `req.query` es de solo lectura: nunca se reasigna.
 * Si la validación falla, Zod lanza y el errorHandler responde 400.
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req, res, next) => {
    const validated: Validated = {};
    if (schemas.body) validated.body = schemas.body.parse(req.body);
    if (schemas.query) validated.query = schemas.query.parse(req.query);
    if (schemas.params) validated.params = schemas.params.parse(req.params);
    res.locals.validated = validated;
    next();
  };
}
