import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError } from '../lib/http-error.js';
import { errorHandler } from './error-handler.js';

function appWithError(error: unknown) {
  const app = express();
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('HttpError → su status, code y message', async () => {
    const res = await request(appWithError(new HttpError(404, 'NOT_FOUND', 'No existe'))).get('/boom');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No existe' } });
  });

  it('ZodError → 400 VALIDATION_ERROR con details solo de los campos inválidos', async () => {
    const schema = z.strictObject({ name: z.string(), age: z.number() });
    const zodError = schema.safeParse({ name: 'Ana', age: 'x' }).error;
    const res = await request(appWithError(zodError)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveLength(1);
    expect(res.body.error.details[0].field).toBe('age');
  });

  it('error desconocido → 500 genérico, sin stack ni mensaje interno', async () => {
    const res = await request(
      appWithError(new Error('connection to postgres://user:pass@db failed at /srv/app/db.ts')),
    ).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' } });
    expect(res.text).not.toMatch(/postgres|pass|stack|\.ts/i);
  });

  describe('errores de express.json', () => {
    function appWithJson(limit = '1kb') {
      const app = express();
      app.post('/echo', express.json({ limit }), (req, res) => {
        res.json({ got: req.body });
      });
      app.use(errorHandler);
      return app;
    }

    it('JSON roto → 400 INVALID_JSON, sin el texto interno del parser', async () => {
      const res = await request(appWithJson()).post('/echo').set('Content-Type', 'application/json').send('{"a": ');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: { code: 'INVALID_JSON', message: 'El cuerpo no es un JSON válido' } });
    });

    it('cuerpo demasiado grande → 400 PAYLOAD_TOO_LARGE (la v1 solo usa el código 400)', async () => {
      const res = await request(appWithJson('1kb')).post('/echo').send({ text: 'x'.repeat(5000) });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('errores conocidos de Prisma', () => {
    function prismaError(code: string) {
      const error = new Error('Unique constraint failed on the fields: (`slug`) en la tabla "Product"');
      error.name = 'PrismaClientKnownRequestError';
      Object.assign(error, { code });
      return error;
    }

    it.each(['P2002', 'P2003'])('%s → 409 CONFLICT sin detalles de la base', async (code) => {
      const res = await request(appWithError(prismaError(code))).get('/boom');
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: { code: 'CONFLICT', message: 'La operación entra en conflicto con los datos existentes' },
      });
      expect(res.text).not.toMatch(/slug|Product|Unique/);
    });

    it('P2025 → 404 NOT_FOUND', async () => {
      const res = await request(appWithError(prismaError('P2025'))).get('/boom');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('cualquier otro código de Prisma → 500 genérico', async () => {
      const res = await request(appWithError(prismaError('P1001'))).get('/boom');
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('INTERNAL_ERROR');
    });
  });
});
