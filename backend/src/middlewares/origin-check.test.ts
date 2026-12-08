import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from './error-handler.js';
import { createOriginCheck } from './origin-check.js';

const app = express();
app.post('/x', createOriginCheck(['https://www.inoxidablejf.com']), (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

describe('createOriginCheck', () => {
  it('deja pasar un Origin de la lista blanca', async () => {
    const res = await request(app).post('/x').set('Origin', 'https://www.inoxidablejf.com');
    expect(res.status).toBe(200);
  });

  it('rechaza con 403 un Origin que no está en la lista', async () => {
    const res = await request(app).post('/x').set('Origin', 'https://malo.example');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
  });

  it('rechaza un Origin que solo se parece (subdominio, http o barra final)', async () => {
    for (const origin of ['https://www.inoxidablejf.com.malo.example', 'http://www.inoxidablejf.com', 'https://www.inoxidablejf.com/']) {
      expect((await request(app).post('/x').set('Origin', origin)).status).toBe(403);
    }
  });

  it('sin Origin sigue de largo: no es un navegador y lo frenan los demás controles', async () => {
    const res = await request(app).post('/x');
    expect(res.status).toBe(200);
  });
});
