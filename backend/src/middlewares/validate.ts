import type { RequestHandler, Response } from 'express';
import type { ZodType, output } from 'zod';

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

export type Validated = { body?: unknown; query?: unknown; params?: unknown };

/**
 * Lee lo que `validate` dejó en `res.locals.validated`, con el tipo que produce el esquema.
 * Si el middleware no corrió antes, falla: nunca se usa `req.body` ni `req.params` sin validar.
 */
// El esquema no se usa en tiempo de ejecución: solo fija el tipo de salida.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function validatedOf<S extends ZodType>(res: Response, key: keyof Validated, _schema: S): output<S> {
  const validated = res.locals['validated'] as Validated | undefined;
  if (!validated || !(key in validated)) throw new Error(`validate() no corrió para "${key}"`);
  return validated[key] as output<S>;
}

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
