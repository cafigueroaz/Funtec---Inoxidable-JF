import { describe, expect, it } from 'vitest';
import { ConfigError } from './env.js';
import { loadWorkerConfig } from './worker-env.js';

const base = { DATABASE_URL: 'postgresql://funtec_app:clave-ficticia@localhost:5432/funtec_dev' };
const withMail = {
  ...base,
  BREVO_API_KEY: 'clave-ficticia-de-brevo',
  MAIL_SENDER_EMAIL: 'avisos@example.com',
  MAIL_TO: 'ventas@example.com',
};

const messageOf = (env: Record<string, string>) => {
  try {
    loadWorkerConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as Error).message;
  }
  throw new Error('la configuración debía fallar');
};

describe('loadWorkerConfig', () => {
  it('usa los valores aprobados por defecto y arranca sin proveedor de correo', () => {
    expect(loadWorkerConfig(base)).toEqual({
      nodeEnv: 'development',
      logLevel: 'info',
      databaseUrl: base.DATABASE_URL,
      intervalMs: 30_000,
      lockMs: 300_000,
      batchSize: 10,
      backoffMinutes: [1, 5, 15, 60],
      sendTimeoutMs: 10_000,
      mail: null,
    });
  });

  it('con BREVO_API_KEY arma la configuración de correo', () => {
    expect(loadWorkerConfig(withMail).mail).toEqual({
      apiKey: 'clave-ficticia-de-brevo',
      senderEmail: 'avisos@example.com',
      senderName: 'FUNTEC',
      to: 'ventas@example.com',
    });
  });

  it('exige remitente y destinatario cuando hay clave, y nombra la variable sin mostrar su valor', () => {
    const message = messageOf({ ...base, BREVO_API_KEY: 'clave-ficticia-de-brevo' });
    expect(message).toContain('MAIL_SENDER_EMAIL');
    expect(message).toContain('MAIL_TO');
    expect(message).not.toContain('clave-ficticia-de-brevo');
  });

  it('exige la conexión a la base', () => {
    expect(messageOf({})).toContain('DATABASE_URL');
  });

  it('acepta valores propios dentro de los límites', () => {
    const config = loadWorkerConfig({
      ...base,
      WORKER_INTERVAL_SECONDS: '60',
      WORKER_LOCK_MINUTES: '10',
      WORKER_BATCH_SIZE: '20',
      WORKER_BACKOFF_MINUTES: '2, 10, 30, 120',
      MAIL_SEND_TIMEOUT_SECONDS: '15',
    });
    expect(config).toMatchObject({ intervalMs: 60_000, lockMs: 600_000, batchSize: 20, backoffMinutes: [2, 10, 30, 120], sendTimeoutMs: 15_000 });
  });

  it.each([
    ['WORKER_INTERVAL_SECONDS', '1'],
    ['WORKER_INTERVAL_SECONDS', 'abc'],
    ['WORKER_LOCK_MINUTES', '0'],
    ['WORKER_BATCH_SIZE', '0'],
    ['WORKER_BATCH_SIZE', '500'],
    ['WORKER_BACKOFF_MINUTES', '1,5,15'],
    ['WORKER_BACKOFF_MINUTES', '1,5,15,60,120'],
    ['WORKER_BACKOFF_MINUTES', '1,5,x,60'],
    ['WORKER_BACKOFF_MINUTES', '0,5,15,60'],
    ['MAIL_SEND_TIMEOUT_SECONDS', '0'],
  ])('rechaza %s=%s', (name, value) => {
    expect(messageOf({ ...base, [name]: value })).toContain(name);
  });

  it('el bloqueo debe cubrir el peor caso de un lote', () => {
    // 50 avisos x 60 s = 3000 s = 50 min; un bloqueo de 5 min no alcanza.
    expect(messageOf({ ...base, WORKER_BATCH_SIZE: '50', MAIL_SEND_TIMEOUT_SECONDS: '60' })).toContain('WORKER_LOCK_MINUTES');
  });

  it('rechaza un remitente con saltos de línea o un correo que no es una dirección simple', () => {
    expect(messageOf({ ...withMail, MAIL_SENDER_NAME: 'FUNTEC\r\nBcc: otro@example.com' })).toContain('MAIL_SENDER_NAME');
    expect(messageOf({ ...withMail, MAIL_TO: 'Ventas <ventas@example.com>' })).toContain('MAIL_TO');
    expect(messageOf({ ...withMail, MAIL_SENDER_EMAIL: 'a@b.com,c@d.com' })).toContain('MAIL_SENDER_EMAIL');
  });
});
