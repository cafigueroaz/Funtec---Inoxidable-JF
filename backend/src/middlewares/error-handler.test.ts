import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError } from '../lib/http-error.js';
import { errorHandler } from './error-handler.js';

function appThatThrows(error: unknown) {
  const app = express();
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('HttpError → su status, code y message', async () => {
    const res = await request(appThatThrows(new HttpError(404, 'NOT_FOUND', 'No existe'))).get('/boom');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No existe' } });
  });

  it('ZodError → 400 VALIDATION_ERROR con details solo de los campos inválidos', async () => {
    const schema = z.strictObject({ name: z.string(), age: z.number() });
    const zodError = schema.safeParse({ name: 'Ana', age: 'x' }).error;
    const res = await request(appThatThrows(zodError)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveLength(1);
    expect(res.body.error.details[0].field).toBe('age');
  });

  it('error desconocido → 500 genérico, sin stack ni mensaje interno', async () => {
    const res = await request(
      appThatThrows(new Error('connection to postgres://user:pass@db failed at /srv/app/db.ts')),
    ).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' } });
    expect(res.text).not.toMatch(/postgres|pass|stack|\.ts/i);
  });
});
