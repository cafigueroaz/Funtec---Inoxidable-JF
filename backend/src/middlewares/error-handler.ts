import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError, type ErrorDetail } from '../lib/http-error.js';

const BODY_ERROR_MESSAGES: Record<string, { code: string; message: string }> = {
  'entity.parse.failed': { code: 'INVALID_JSON', message: 'El cuerpo no es un JSON válido' },
  'entity.too.large': { code: 'PAYLOAD_TOO_LARGE', message: 'El cuerpo es demasiado grande' },
  'encoding.unsupported': { code: 'INVALID_BODY', message: 'Codificación no soportada' },
  'charset.unsupported': { code: 'INVALID_BODY', message: 'Codificación no soportada' },
  'request.aborted': { code: 'INVALID_BODY', message: 'No se pudo leer el cuerpo de la petición' },
  'request.size.invalid': { code: 'INVALID_BODY', message: 'No se pudo leer el cuerpo de la petición' },
};

/** Los errores de body-parser traen `type`; el mensaje del cliente nunca incluye su texto interno. */
function readBodyParserError(err: unknown): { code: string; message: string } | undefined {
  if (typeof err !== 'object' || err === null || !('type' in err)) return undefined;
  const type = (err as { type: unknown }).type;
  return typeof type === 'string' ? BODY_ERROR_MESSAGES[type] : undefined;
}

/** Código de un error conocido de Prisma, sin importar el cliente generado (así no se acopla). */
function readPrismaCode(err: unknown): string | undefined {
  if (!(err instanceof Error) || err.name !== 'PrismaClientKnownRequestError') return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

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

  // Errores de express.json (JSON roto, cuerpo muy grande, charset): la v1 solo usa el código 400.
  const bodyError = readBodyParserError(err);
  if (bodyError) {
    res.status(400).json({ error: bodyError });
    return;
  }

  // Prisma (decidido en la Skill): P2002 y P2003 -> 409, P2025 -> 404. Sin detalles de la base.
  const prismaCode = readPrismaCode(err);
  if (prismaCode === 'P2002' || prismaCode === 'P2003') {
    req.log?.warn({ prismaCode }, 'database conflict');
    res.status(409).json({ error: { code: 'CONFLICT', message: 'La operación entra en conflicto con los datos existentes' } });
    return;
  }
  if (prismaCode === 'P2025') {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recurso no encontrado' } });
    return;
  }

  req.log?.error({ err }, 'unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' } });
};
