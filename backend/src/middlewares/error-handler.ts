import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError, type ErrorDetail } from '../lib/http-error.js';

/**
 * Único manejador de errores. Al cliente solo le llega { error: { code, message, details? } }.
 * El detalle técnico (stack, mensajes internos) va solo al log.
 */
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
    return;
  }

  if (err instanceof ZodError) {
    const details: ErrorDetail[] = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Datos inválidos', details } });
    return;
  }

  req.log?.error({ err }, 'unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' } });
};
