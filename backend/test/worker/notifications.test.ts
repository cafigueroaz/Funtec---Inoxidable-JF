import { Writable } from 'node:stream';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MailConfig } from '../../src/config/worker-env.js';
import { createLogger } from '../../src/lib/logger.js';
import { createBrevoMailer } from '../../src/lib/mailer.js';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { startWorker } from '../../src/worker/loop.js';
import { runCycle, type WorkerDeps } from '../../src/worker/notifications.js';
import { adminPool, appPrisma, insertCategory, insertLead, insertProduct, resetDatabase } from '../db/helpers.js';
import { startFakeBrevo, type FakeBrevo } from './fake-brevo.js';

const mailConfig: MailConfig = {
  apiKey: 'clave-ficticia-de-brevo',
  senderEmail: 'avisos@example.com',
  senderName: 'FUNTEC',
  to: 'ventas@example.com',
};
const CONFIG = { lockMs: 5 * 60_000, batchSize: 10, backoffMinutes: [1, 5, 15, 60] };
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);

type Row = {
  notificationStatus: string;
  notificationAttempts: number;
  notificationNextAt: Date;
  notificationLockedUntil: Date | null;
  notificationLastError: string | null;
  notifiedAt: Date | null;
};
const SELECT_ROW =
  'SELECT "notificationStatus", "notificationAttempts", "notificationNextAt", "notificationLockedUntil", "notificationLastError", "notifiedAt" FROM "Lead" WHERE id = $1';

describe('worker de avisos (base funtec_test + Brevo falso local)', () => {
  let prisma: PrismaClient;
  let admin: pg.Pool;
  let fake: FakeBrevo;
  const logLines: string[] = [];
  const logger = createLogger(
    'debug',
    new Writable({
      write(chunk: Buffer, _encoding, callback) {
        logLines.push(chunk.toString('utf8'));
        callback();
      },
    }),
  );

  beforeAll(async () => {
    prisma = appPrisma();
    admin = adminPool();
    fake = await startFakeBrevo();
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await admin.end();
    await fake.close();
  });
  beforeEach(async () => {
    await resetDatabase(admin);
    fake.requests.length = 0;
    fake.reply = () => ({ status: 201, body: { messageId: '<fake@example.test>' } });
    logLines.length = 0;
  });

  const deps = (overrides: Partial<WorkerDeps> = {}): WorkerDeps => ({
    prisma,
    logger,
    config: CONFIG,
    mailer: createBrevoMailer(mailConfig, { endpoint: fake.endpoint, timeoutMs: 2000 }),
    ...overrides,
  });
  const row = async (id: string) => (await admin.query<Row>(SELECT_ROW, [id])).rows[0]!;
  const dueLead = (overrides: Record<string, unknown> = {}) => insertLead(admin, { notificationNextAt: minutesAgo(1), ...overrides });
  const sentIds = () => fake.requests.map((r) => /Referencia<\/td><td[^>]*>([0-9a-f-]{36})</.exec(r.body)?.[1]);

  it('envía el aviso, lo marca como enviado y no lo repite', async () => {
    const category = await insertCategory(admin);
    const product = await insertProduct(admin, category, { name: 'Bumper de ejemplo' });
    const id = await dueLead({ productId: product, name: 'Cliente de Prueba' });

    expect(await runCycle(deps())).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 0 });

    const sent = await row(id);
    expect(sent).toMatchObject({ notificationStatus: 'SENT', notificationAttempts: 1, notificationLockedUntil: null, notificationLastError: null });
    expect(sent.notifiedAt).toBeInstanceOf(Date);
    expect(fake.requests).toHaveLength(1);
    const body = JSON.parse(fake.requests[0]!.body) as { subject: string; htmlContent: string; to: { email: string }[] };
    expect(body.subject).toBe('Nueva cotización: Bumper de ejemplo');
    expect(body.to).toEqual([{ email: 'ventas@example.com' }]);
    expect(body.htmlContent).toContain('Cliente de Prueba');
    expect(sentIds()).toEqual([id]);

    expect(await runCycle(deps())).toEqual({ claimed: 0, sent: 0, retried: 0, failed: 0 });
    expect(fake.requests).toHaveLength(1);
  });

  it('un fallo reprograma con 1, 5, 15 y 60 minutos y el quinto es definitivo', async () => {
    fake.reply = () => ({ status: 500, body: { message: 'error' } });
    const id = await dueLead();
    const fixedNow = new Date();
    const expectedMinutes = [1, 5, 15, 60];

    for (const [index, minutes] of expectedMinutes.entries()) {
      const result = await runCycle(deps({ now: () => fixedNow }));
      expect(result).toEqual({ claimed: 1, sent: 0, retried: 1, failed: 0 });
      const state = await row(id);
      expect(state).toMatchObject({
        notificationStatus: 'PENDING',
        notificationAttempts: index + 1,
        notificationLockedUntil: null,
        notificationLastError: 'BREVO_HTTP_500',
      });
      expect(state.notificationNextAt.getTime()).toBe(fixedNow.getTime() + minutes * 60_000);
      // Antes de que llegue la hora, no se reclama.
      expect(await runCycle(deps())).toMatchObject({ claimed: 0 });
      // Se adelanta la hora para el siguiente intento.
      await admin.query('UPDATE "Lead" SET "notificationNextAt" = now() - interval \'1 second\' WHERE id = $1', [id]);
    }

    expect(await runCycle(deps({ now: () => fixedNow }))).toEqual({ claimed: 1, sent: 0, retried: 0, failed: 1 });
    expect(await row(id)).toMatchObject({ notificationStatus: 'FAILED', notificationAttempts: 5, notificationLastError: 'BREVO_HTTP_500' });

    // FAILED es definitivo: ningún ciclo posterior vuelve a intentarlo.
    await admin.query('UPDATE "Lead" SET "notificationNextAt" = now() - interval \'1 hour\' WHERE id = $1', [id]);
    expect(await runCycle(deps())).toMatchObject({ claimed: 0 });
    expect(fake.requests).toHaveLength(5);
  });

  it('un aviso que falló y luego se envía queda sin error', async () => {
    const id = await dueLead();
    fake.reply = () => ({ status: 429, body: {} });
    await runCycle(deps());
    expect((await row(id)).notificationLastError).toBe('BREVO_HTTP_429');

    fake.reply = () => ({ status: 201, body: {} });
    await admin.query('UPDATE "Lead" SET "notificationNextAt" = now() - interval \'1 second\' WHERE id = $1', [id]);
    await runCycle(deps());
    expect(await row(id)).toMatchObject({ notificationStatus: 'SENT', notificationAttempts: 2, notificationLastError: null });
  });

  it('un corte de red o un tiempo agotado también reprograman', async () => {
    const id = await dueLead();
    fake.reply = () => ({ status: 201, destroy: true });
    await runCycle(deps());
    expect((await row(id)).notificationLastError).toBe('BREVO_NETWORK');

    await admin.query('UPDATE "Lead" SET "notificationNextAt" = now() - interval \'1 second\' WHERE id = $1', [id]);
    fake.reply = () => ({ status: 201, delayMs: 1500 });
    await runCycle(deps({ mailer: createBrevoMailer(mailConfig, { endpoint: fake.endpoint, timeoutMs: 200 }) }));
    expect(await row(id)).toMatchObject({ notificationStatus: 'PENDING', notificationAttempts: 2, notificationLastError: 'BREVO_TIMEOUT' });
  });

  it('recupera un aviso cuyo worker cayó: el bloqueo vence y se envía', async () => {
    const id = await insertLead(admin, {
      notificationStatus: 'SENDING',
      notificationAttempts: 1,
      notificationLockedUntil: minutesAgo(1),
      notificationNextAt: minutesAgo(10),
    });
    expect(await runCycle(deps())).toMatchObject({ claimed: 1, sent: 1 });
    expect(await row(id)).toMatchObject({ notificationStatus: 'SENT', notificationAttempts: 2 });
  });

  it('un bloqueo vencido en el último intento se cierra como FAILED sin enviar y sin romper el resto', async () => {
    const stuck = await insertLead(admin, {
      notificationStatus: 'SENDING', notificationAttempts: 5, notificationLockedUntil: minutesAgo(1), notificationNextAt: minutesAgo(30),
    });
    const healthy = await dueLead();

    expect(await runCycle(deps())).toEqual({ claimed: 1, sent: 1, retried: 0, failed: 1 });
    expect(await row(stuck)).toMatchObject({ notificationStatus: 'FAILED', notificationLastError: 'WORKER_STOPPED_AT_LAST_ATTEMPT' });
    expect((await row(healthy)).notificationStatus).toBe('SENT');
    expect(sentIds()).toEqual([healthy]);
  });

  it('dos workers a la vez envían cada aviso exactamente una vez', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) ids.push(await dueLead());

    const results = await Promise.all([runCycle(deps()), runCycle(deps())]);
    results.push(...(await Promise.all([runCycle(deps()), runCycle(deps())])));

    expect(results.reduce((sum, r) => sum + r.sent, 0)).toBe(25);
    expect(fake.requests).toHaveLength(25);
    expect([...sentIds()].sort()).toEqual([...ids].sort());
    const { rows } = await admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM "Lead" WHERE "notificationStatus" = 'SENT'`);
    expect(rows[0]!.n).toBe(25);
  });

  it('si el reclamo cambió mientras se enviaba, el worker viejo no pisa el estado del nuevo', async () => {
    const id = await dueLead();
    fake.reply = () => ({ status: 201, delayMs: 300 });

    const cycle = runCycle(deps());
    await new Promise((resolve) => setTimeout(resolve, 120));
    // Otro worker reclamó el aviso mientras éste esperaba al proveedor (intento 2).
    await admin.query('UPDATE "Lead" SET "notificationAttempts" = 2 WHERE id = $1', [id]);
    const result = await cycle;

    expect(result).toMatchObject({ claimed: 1, sent: 0 });
    expect(await row(id)).toMatchObject({ notificationStatus: 'SENDING', notificationAttempts: 2, notifiedAt: null });
  });

  it('sin proveedor de correo no reclama nada: los avisos esperan sin perderse', async () => {
    const id = await dueLead();
    // Una base que explota si se la toca: sin proveedor, el ciclo ni la consulta.
    const untouchable = new Proxy({}, { get: () => { throw new Error('no debe consultar la base'); } }) as PrismaClient;

    expect(await runCycle(deps({ mailer: null, prisma: untouchable }))).toEqual({ claimed: 0, sent: 0, retried: 0, failed: 0 });
    expect(await row(id)).toMatchObject({ notificationStatus: 'PENDING', notificationAttempts: 0 });

    // Cuando por fin hay proveedor, el aviso que esperaba sale.
    expect(await runCycle(deps())).toMatchObject({ sent: 1 });
  });

  it('los logs llevan el id del lead y nunca datos personales', async () => {
    const category = await insertCategory(admin);
    const product = await insertProduct(admin, category);
    const secrets = {
      name: 'Nombre Privado Zeta',
      phone: '+573109998877',
      email: 'privado.zeta@example.com',
      message: 'Mensaje privado con detalles únicos 4471',
      vehicleBrand: 'MarcaPrivadaZeta',
    };
    const failing = await dueLead({ ...secrets, productId: product });
    fake.reply = () => ({ status: 400, body: { code: 'invalid_parameter', message: `bad ${secrets.email} ${secrets.phone}` } });
    await runCycle(deps());
    fake.reply = () => ({ status: 201, body: {} });
    await admin.query('UPDATE "Lead" SET "notificationNextAt" = now() - interval \'1 second\' WHERE id = $1', [failing]);
    await runCycle(deps());

    const logs = logLines.join('');
    expect(logs).toContain(failing);
    expect(logs).toContain('notification_retry');
    expect(logs).toContain('notification_sent');
    for (const value of Object.values(secrets)) expect(logs).not.toContain(value);
    expect(logs).not.toContain('clave-ficticia-de-brevo');
  });
});

describe('bucle del worker', () => {
  it('sin proveedor avisa una vez, no toca la base y se detiene al instante', async () => {
    const lines: string[] = [];
    const logger = createLogger(
      'debug',
      new Writable({
        write(chunk: Buffer, _encoding, callback) {
          lines.push(chunk.toString('utf8'));
          callback();
        },
      }),
    );
    const untouchable = new Proxy({}, { get: () => { throw new Error('no debe consultar la base'); } }) as PrismaClient;

    const worker = startWorker({ prisma: untouchable, logger, mailer: null, config: CONFIG, intervalMs: 60_000 });
    const started = Date.now();
    await worker.stop();

    expect(Date.now() - started).toBeLessThan(1000);
    expect(lines.filter((line) => line.includes('worker_without_mailer'))).toHaveLength(1);
    expect(lines.join('')).not.toContain('cycle_error');
  });

  it('una caída de la base se registra y no mata el bucle', async () => {
    const lines: string[] = [];
    const logger = createLogger(
      'debug',
      new Writable({
        write(chunk: Buffer, _encoding, callback) {
          lines.push(chunk.toString('utf8'));
          callback();
        },
      }),
    );
    const broken = { $queryRaw: () => Promise.reject(new Error('conexión caída: postgresql://usuario:clave@host/db')) } as unknown as PrismaClient;
    const mailer = createBrevoMailer(mailConfig, { endpoint: 'http://127.0.0.1:1/x', timeoutMs: 100 });

    const worker = startWorker({ prisma: broken, logger, mailer, config: CONFIG, intervalMs: 5 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    await worker.stop();

    const text = lines.join('');
    expect(lines.filter((line) => line.includes('cycle_error')).length).toBeGreaterThan(1);
    expect(text).not.toContain('usuario:clave');
  });
});
