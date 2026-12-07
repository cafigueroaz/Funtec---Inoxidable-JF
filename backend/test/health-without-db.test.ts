import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { testConfig } from './helpers.js';

// Puerto 1: nada escucha. Representa una base de datos caída.
const unreachable = 'postgresql://funtec_app:clave-ficticia@127.0.0.1:1/funtec_test';

describe('GET /api/v1/health sin base de datos', () => {
  it('responde 200 aunque la base no esté disponible (no la consulta)', async () => {
    const app = createApp(testConfig({ databaseUrl: unreachable }));
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({ data: { status: 'ok' } });
  });

  it('crear el cliente de Prisma no se conecta a la base', () => {
    expect(() => createPrismaClient(unreachable)).not.toThrow();
  });
});
