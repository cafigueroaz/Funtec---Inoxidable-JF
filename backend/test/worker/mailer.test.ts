import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MailConfig } from '../../src/config/worker-env.js';
import { BREVO_ENDPOINT, createBrevoMailer, MailerError } from '../../src/lib/mailer.js';
import { startFakeBrevo, type FakeBrevo } from './fake-brevo.js';

const mail: MailConfig = {
  apiKey: 'clave-ficticia-de-brevo',
  senderEmail: 'avisos@example.com',
  senderName: 'FUNTEC',
  to: 'ventas@example.com',
};
const message = { subject: 'Nueva cotización: Bumper de ejemplo', html: '<p>hola</p>' };

describe('mailer de Brevo (contra un servidor falso local)', () => {
  let fake: FakeBrevo;
  beforeAll(async () => {
    fake = await startFakeBrevo();
  });
  afterAll(() => fake.close());
  beforeEach(() => {
    fake.requests.length = 0;
    fake.reply = () => ({ status: 201, body: { messageId: '<fake@example.test>' } });
  });

  const mailer = (timeoutMs?: number) => createBrevoMailer(mail, { endpoint: fake.endpoint, ...(timeoutMs ? { timeoutMs } : {}) });
  const failure = async (promise: Promise<void>) => {
    const error = await promise.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(MailerError);
    return (error as MailerError).code;
  };

  it('por defecto apunta a la API de Brevo', () => {
    expect(BREVO_ENDPOINT).toBe('https://api.brevo.com/v3/smtp/email');
  });

  it('envía la petición como documenta Brevo: POST, api-key, JSON, remitente y destinatario fijos', async () => {
    await mailer().send(message);

    expect(fake.requests).toHaveLength(1);
    const request = fake.requests[0]!;
    expect(request.method).toBe('POST');
    expect(request.headers['api-key']).toBe('clave-ficticia-de-brevo');
    expect(request.headers['content-type']).toBe('application/json');
    expect(request.headers['accept']).toBe('application/json');
    expect(JSON.parse(request.body)).toEqual({
      sender: { name: 'FUNTEC', email: 'avisos@example.com' },
      to: [{ email: 'ventas@example.com' }],
      subject: 'Nueva cotización: Bumper de ejemplo',
      htmlContent: '<p>hola</p>',
    });
  });

  it('el asunto va en una sola línea y con largo limitado', async () => {
    await mailer().send({ subject: `Uno\r\nBcc: otro@example.com\u0000 ${'x'.repeat(400)}`, html: '<p>x</p>' });
    const { subject } = JSON.parse(fake.requests[0]!.body) as { subject: string };
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject.includes(String.fromCharCode(0))).toBe(false);
    expect(subject.length).toBeLessThanOrEqual(150);
  });

  it('acepta cualquier 2xx (201 enviado, 202 programado)', async () => {
    fake.reply = () => ({ status: 202, body: {} });
    await expect(mailer().send(message)).resolves.toBeUndefined();
  });

  it('un 400 guarda el código corto del proveedor y nada más', async () => {
    fake.reply = () => ({ status: 400, body: { code: 'invalid_parameter', message: 'to: ventas@example.com is not valid' } });
    const code = await failure(mailer().send(message));
    expect(code).toBe('BREVO_HTTP_400_invalid_parameter');
  });

  it('normaliza códigos con espacios y descarta los que no tienen la forma esperada', async () => {
    fake.reply = () => ({ status: 400, body: { code: 'Insufficient credits', message: 'x' } });
    expect(await failure(mailer().send(message))).toBe('BREVO_HTTP_400_insufficient_credits');

    fake.reply = () => ({ status: 401, body: '<html>no es JSON</html>' });
    expect(await failure(mailer().send(message))).toBe('BREVO_HTTP_401');
  });

  it.each([401, 402, 403, 429, 500, 503])('un %i queda como código de estado, sin el mensaje del proveedor', async (status) => {
    fake.reply = () => ({ status, body: { message: 'texto con datos: +573001234567' } });
    const code = await failure(mailer().send(message));
    expect(code).toBe(`BREVO_HTTP_${status}`);
    expect(code).not.toContain('573');
  });

  it('agotar el tiempo da BREVO_TIMEOUT', async () => {
    fake.reply = () => ({ status: 201, delayMs: 1500 });
    expect(await failure(mailer(200).send(message))).toBe('BREVO_TIMEOUT');
  });

  it('un corte de red da BREVO_NETWORK', async () => {
    fake.reply = () => ({ status: 201, destroy: true });
    expect(await failure(mailer().send(message))).toBe('BREVO_NETWORK');
  });

  it('un servidor que no existe da BREVO_NETWORK y el error no revela la clave ni la dirección', async () => {
    const dead = createBrevoMailer(mail, { endpoint: 'http://127.0.0.1:1/v3/smtp/email', timeoutMs: 2000 });
    const error = await dead.send(message).then(
      () => undefined,
      (e: unknown) => e as MailerError,
    );
    expect(error?.code).toBe('BREVO_NETWORK');
    expect(JSON.stringify({ message: error?.message, stack: error?.stack, cause: error?.cause })).not.toContain('clave-ficticia');
  });

  it('no sigue redirecciones: la clave no viaja a otro lugar', async () => {
    // Un segundo servidor hace de "otro lugar": si el mailer siguiera la redirección, recibiría la petición.
    const elsewhere = await startFakeBrevo();
    try {
      fake.reply = () => ({ status: 302, location: elsewhere.endpoint });
      expect(await failure(mailer().send(message))).toBe('BREVO_NETWORK');
      expect(fake.requests).toHaveLength(1);
      expect(elsewhere.requests).toHaveLength(0);
    } finally {
      await elsewhere.close();
    }
  });
});
