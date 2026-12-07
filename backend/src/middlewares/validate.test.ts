import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorHandler } from './error-handler.js';
import { validate } from './validate.js';

const query = z.strictObject({ page: z.coerce.number().int().min(1).default(1) });

function buildApp() {
  const app = express();
  app.get('/items', validate({ query }), (req, res) => {
    res.json({ validated: res.locals.validated, rawQuery: req.query });
  });
  app.use(errorHandler);
  return app;
}

describe('validate', () => {
  it('deja lo validado en res.locals.validated y no toca req.query', async () => {
    const res = await request(buildApp()).get('/items?page=2');
    expect(res.status).toBe(200);
    expect(res.body.validated.query).toEqual({ page: 2 });
    expect(res.body.rawQuery).toEqual({ page: '2' });
  });

  it('aplica los valores por defecto', async () => {
    const res = await request(buildApp()).get('/items');
    expect(res.body.validated.query).toEqual({ page: 1 });
  });

  it('rechaza campos desconocidos con 400', async () => {
    const res = await request(buildApp()).get('/items?status=DRAFT');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rechaza valores inválidos con 400', async () => {
    const res = await request(buildApp()).get('/items?page=0');
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('page');
  });
});
