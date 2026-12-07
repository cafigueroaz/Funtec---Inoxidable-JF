import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminPool, appPool, insertLead, resetDatabase } from './helpers.js';

// Sentencia de "Reclamo de notificaciones" (postgresql-prisma). En la fase 4 vivirá en el módulo
// del worker y esta prueba se moverá a llamarla desde allí. Aquí se comprueba que el usuario de
// la API (funtec_app) tiene los permisos justos para ejecutarla.
const CLAIM = `
UPDATE "Lead"
SET "notificationStatus" = 'SENDING',
    "notificationLockedUntil" = now() + interval '5 minutes',
    "notificationAttempts" = "notificationAttempts" + 1,
    "updatedAt" = now()
WHERE id IN (
  SELECT id FROM "Lead"
  WHERE ("notificationStatus" = 'PENDING' AND "notificationNextAt" <= now())
     OR ("notificationStatus" = 'SENDING' AND "notificationLockedUntil" < now())
  ORDER BY "notificationNextAt"
  LIMIT 10
  FOR UPDATE SKIP LOCKED
)
RETURNING id`;

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
const minutesAhead = (n: number) => new Date(Date.now() + n * 60_000);

describe('reclamo atómico de notificaciones (como funtec_app)', () => {
  let app: pg.Pool;
  let admin: pg.Pool;
  beforeAll(() => {
    app = appPool();
    admin = adminPool();
  });
  afterAll(async () => {
    await app.end();
    await admin.end();
  });
  beforeEach(() => resetDatabase(admin));

  const claim = async () => (await app.query<{ id: string }>(CLAIM)).rows.map((r) => r.id);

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

  it('reclamar suma un intento y bloquea el lead', async () => {
    const id = await insertLead(admin, { notificationNextAt: minutesAgo(1) });
    expect(await claim()).toEqual([id]);

    const { rows } = await admin.query<{ notificationAttempts: number; locked: boolean }>(
      `SELECT "notificationAttempts", "notificationLockedUntil" > now() AS locked FROM "Lead" WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toEqual({ notificationAttempts: 1, locked: true });
  });

  it('un bloqueo vencido se vuelve a reclamar', async () => {
    const id = await insertLead(admin, {
      notificationStatus: 'SENDING',
      notificationAttempts: 2,
      notificationLockedUntil: minutesAgo(1),
      notificationNextAt: minutesAgo(10),
    });
    expect(await claim()).toEqual([id]);

    const { rows } = await admin.query('SELECT "notificationAttempts" AS a FROM "Lead" WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ a: 3 });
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
});
