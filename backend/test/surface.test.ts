import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { testConfig } from './helpers.js';

const app = createApp(testConfig());
const notFoundBody = { error: { code: 'NOT_FOUND', message: 'Recurso no encontrado' } };

describe('superficie pública de la API', () => {
  it.each(['/api/v1/no-existe', '/api/v1/leads', '/api/v1/leads/1', '/admin', '/login', '/api/v1/docs', '/'])(
    'GET %s responde 404 con el formato de error',
    async (path) => {
      const res = await request(app).get(path);
      expect(res.status).toBe(404);
      expect(res.body).toStrictEqual(notFoundBody);
    },
  );

  it.each(['put', 'patch', 'delete', 'post'] as const)('%s /api/v1/health responde 404', async (method) => {
    const res = await request(app)[method]('/api/v1/health');
    expect(res.status).toBe(404);
    expect(res.body).toStrictEqual(notFoundBody);
  });
});

describe('CORS', () => {
  it('un origen permitido recibe Access-Control-Allow-Origin', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://www.inoxidablejf.com');
    expect(res.headers['access-control-allow-origin']).toBe('https://www.inoxidablejf.com');
  });

  it('un origen no permitido no lo recibe', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://malo.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('nunca envía Access-Control-Allow-Credentials', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://www.inoxidablejf.com');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('el preflight solo permite GET y POST con Content-Type', async () => {
    const res = await request(app)
      .options('/api/v1/health')
      .set('Origin', 'https://www.inoxidablejf.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-methods']).toBe('GET,POST');
    expect(res.headers['access-control-allow-headers']).toBe('Content-Type');
  });
});

describe('límite general de peticiones', () => {
  const limited = () => createApp(testConfig(), { rateLimit: { windowMs: 60_000, limit: 3 } });

  it('al pasar el límite responde 429 con el formato de error', async () => {
    const agent = request(limited());
    for (let i = 0; i < 3; i++) {
      expect((await agent.get('/api/v1/health')).status).toBe(200);
    }
    const res = await agent.get('/api/v1/health');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('cambiar X-Forwarded-For no reinicia el conteo (trust proxy = 0)', async () => {
    const agent = request(limited());
    for (let i = 0; i < 3; i++) {
      await agent.get('/api/v1/health').set('X-Forwarded-For', `203.0.113.${i + 1}`);
    }
    const res = await agent.get('/api/v1/health').set('X-Forwarded-For', '198.51.100.99');
    expect(res.status).toBe(429);
  });
});
