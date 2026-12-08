import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { claimLeads, failExhaustedLocks } from '../../src/worker/notifications.js';
import { adminPool, appPrisma, insertLead, resetDatabase } from './helpers.js';

// Reclamo atómico de notificaciones (postgresql-prisma). Se prueba la función REAL del worker, con la
// conexión del usuario de la API (funtec_app): así también se comprueba que sus permisos alcanzan.
const OPTIONS = { lockMs: 5 * 60_000, batchSize: 10 };

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
const minutesAhead = (n: number) => new Date(Date.now() + n * 60_000);

describe('reclamo atómico de notificaciones (como funtec_app)', () => {
  let prisma: PrismaClient;
  let admin: pg.Pool;
  beforeAll(() => {
    prisma = appPrisma();
    admin = adminPool();
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await admin.end();
  });
  beforeEach(() => resetDatabase(admin));

  const claim = async () => (await claimLeads(prisma, OPTIONS)).map((c) => c.id);

  it('dos reclamos simultáneos nunca toman el mismo lead', async () => {
    for (let i = 0; i < 25; i++) await insertLead(admin, { notificationNextAt: minutesAgo(1) });

    const [first, second] = await Promise.all([claim(), claim()]);

    expect(first).toHaveLength(10);
    expect(second).toHaveLength(10);
    expect(new Set([...first, ...second]).size).toBe(20);

    const { rows } = await admin.query<{ notificationStatus: string; n: number }>(
      'SELECT "notificationStatus", count(*)::int AS n FROM "Lead" GROUP BY 1 ORDER BY 1',
    );
    expect(rows).toEqual([
      { notificationStatus: 'PENDING', n: 5 },
      { notificationStatus: 'SENDING', n: 20 },
    ]);
  });

  it('reclamar suma un intento, bloquea el lead y devuelve el número de intento', async () => {
    const id = await insertLead(admin, { notificationNextAt: minutesAgo(1) });
    expect(await claimLeads(prisma, OPTIONS)).toEqual([{ id, attempts: 1 }]);

    const { rows } = await admin.query<{ notificationAttempts: number; locked: boolean }>(
      `SELECT "notificationAttempts", "notificationLockedUntil" > now() AS locked FROM "Lead" WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ notificationAttempts: 1, locked: true });
  });

  it('respeta la duración del bloqueo configurada', async () => {
    const id = await insertLead(admin, { notificationNextAt: minutesAgo(1) });
    await claimLeads(prisma, { lockMs: 90_000, batchSize: 10 });
    const { rows } = await admin.query<{ seconds: number }>(
      `SELECT round(extract(epoch FROM ("notificationLockedUntil" - now())))::int AS seconds FROM "Lead" WHERE id = $1`,
      [id],
    );
    expect(rows[0]!.seconds).toBeGreaterThan(80);
    expect(rows[0]!.seconds).toBeLessThanOrEqual(90);
  });

  it('un bloqueo vencido se vuelve a reclamar', async () => {
    const id = await insertLead(admin, {
      notificationStatus: 'SENDING',
      notificationAttempts: 2,
      notificationLockedUntil: minutesAgo(1),
      notificationNextAt: minutesAgo(10),
    });
    expect(await claimLeads(prisma, OPTIONS)).toEqual([{ id, attempts: 3 }]);
  });

  it('no reclama lo que está bloqueado, programado a futuro, enviado o fallido', async () => {
    await insertLead(admin, {
      notificationStatus: 'SENDING', notificationLockedUntil: minutesAhead(3), notificationNextAt: minutesAgo(5),
    });
    await insertLead(admin, { notificationNextAt: minutesAhead(15) });
    await insertLead(admin, { notificationStatus: 'SENT', notificationNextAt: minutesAgo(5) });
    await insertLead(admin, { notificationStatus: 'FAILED', notificationAttempts: 5, notificationNextAt: minutesAgo(5) });

    expect(await claim()).toEqual([]);
  });

  it('un aviso con el bloqueo vencido en su quinto intento no rompe el lote: se cierra como FAILED', async () => {
    // Reclamarlo sumaría un sexto intento y el CHECK de la base haría fallar TODO el UPDATE.
    const stuck = await insertLead(admin, {
      notificationStatus: 'SENDING',
      notificationAttempts: 5,
      notificationLockedUntil: minutesAgo(1),
      notificationNextAt: minutesAgo(30),
    });
    const healthy = await insertLead(admin, { notificationNextAt: minutesAgo(1) });

    expect(await failExhaustedLocks(prisma)).toEqual([stuck]);
    expect(await claim()).toEqual([healthy]);

    const { rows } = await admin.query<{ notificationStatus: string; notificationLastError: string; notificationAttempts: number }>(
      'SELECT "notificationStatus", "notificationLastError", "notificationAttempts" FROM "Lead" WHERE id = $1',
      [stuck],
    );
    expect(rows[0]).toEqual({
      notificationStatus: 'FAILED',
      notificationLastError: 'WORKER_STOPPED_AT_LAST_ATTEMPT',
      notificationAttempts: 5,
    });
  });

  it('aunque no se hubiera cerrado antes, el reclamo nunca pasa de 5 intentos', async () => {
    await insertLead(admin, {
      notificationStatus: 'SENDING', notificationAttempts: 5, notificationLockedUntil: minutesAgo(1), notificationNextAt: minutesAgo(30),
    });
    expect(await claim()).toEqual([]);
  });
});
