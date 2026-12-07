import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { testConfig } from './helpers.js';

const app = createApp(testConfig());

describe('GET /api/v1/health', () => {
  it('responde 200 con exactamente { data: { status: "ok" } }', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ data: { status: 'ok' } });
  });

  it('lleva Cache-Control: no-store', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('envía las cabeceras de helmet y no anuncia Express', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('no expone versión, entorno ni nada más que el estado', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(Object.keys(res.body)).toEqual(['data']);
    expect(Object.keys(res.body.data)).toEqual(['status']);
    expect(res.headers['server']).toBeUndefined();
  });
});
