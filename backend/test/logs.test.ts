import { Writable } from 'node:stream';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/lib/logger.js';
import { testConfig } from './helpers.js';

function capture() {
  let output = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  return { stream, read: () => output };
}

describe('logs', () => {
  it('registran la petición pero no cookies, authorization ni el cuerpo', async () => {
    const sink = capture();
    const app = createApp(testConfig(), { logger: createLogger('info', sink.stream) });

    await request(app)
      .post('/api/v1/health?token=abc123')
      .set('Cookie', 'sesion=COOKIE-SECRETA')
      .set('Authorization', 'Bearer TOKEN-SECRETO')
      .send({ phone: '3001234567', message: 'MENSAJE-PRIVADO' });

    const logs = sink.read();
    expect(logs).toContain('request completed');
    expect(logs).not.toContain('COOKIE-SECRETA');
    expect(logs).not.toContain('TOKEN-SECRETO');
    expect(logs).not.toContain('3001234567');
    expect(logs).not.toContain('MENSAJE-PRIVADO');
    expect(logs).not.toContain('abc123');
  });
});
