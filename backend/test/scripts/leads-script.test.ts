import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runLeads, parseFilters } from '../../scripts/lib/leads-run.js';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { adminPool, insertCategory, insertLead, insertProduct, resetDatabase } from '../db/helpers.js';
import { adminPrisma } from './helpers.js';

describe('scripts/leads.ts (base funtec_test, conexión de administración)', () => {
  let prisma: PrismaClient;
  let admin: pg.Pool;
  beforeAll(() => {
    prisma = adminPrisma();
    admin = adminPool();
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await admin.end();
  });
  beforeEach(() => resetDatabase(admin));

  async function run(argv: string[], options: { answers?: string[]; env?: NodeJS.ProcessEnv } = {}) {
    const output: string[] = [];
    const questions: string[] = [];
    const answers = [...(options.answers ?? [])];
    const code = await runLeads(argv, {
      env: options.env ?? {},
      prisma,
      out: (line) => output.push(line),
      ask: async (question) => {
        questions.push(question);
        const answer = answers.shift();
        if (answer === undefined) throw new Error(`Pregunta inesperada: ${question}`);
        return answer;
      },
    });
    return { code, text: output.join('\n'), questions };
  }

  const row = async (id: string) =>
    (await admin.query('SELECT status, "contactedAt", "marketingConsentWithdrawnAt", name, message FROM "Lead" WHERE id = $1', [id])).rows[0] as {
      status: string; contactedAt: Date | null; marketingConsentWithdrawnAt: Date | null; name: string; message: string;
    };
  const marketing = (phone: string, extra: Record<string, unknown> = {}) => ({
    phone, marketingConsent: true, marketingConsentAt: new Date(), marketingPolicyVersion: 'prueba-1', ...extra,
  });

  describe('consultar y filtrar', () => {
    it('lista las más recientes primero, con su estado y el aviso', async () => {
      const older = await insertLead(admin, { name: 'Antiguo Ejemplo', createdAt: new Date(Date.now() - 3_600_000) });
      const newer = await insertLead(admin, { name: 'Reciente Ejemplo' });
      const { code, text } = await run(['list']);
      expect(code).toBe(0);
      expect(text.indexOf(newer.slice(0, 8))).toBeLessThan(text.indexOf(older.slice(0, 8)));
      expect(text).toContain('Reciente Ejemplo');
      expect(text).toContain('PENDING');
      expect(text).toContain('Cotizaciones: 2');
    });

    it('filtra por estado de la cotización y del aviso', async () => {
      await insertLead(admin, { name: 'Pendiente Uno' });
      await insertLead(admin, { name: 'Contactada Dos', status: 'CONTACTED', contactedAt: new Date() });
      await insertLead(admin, { name: 'Fallida Tres', notificationStatus: 'FAILED', notificationAttempts: 5 });
      expect((await run(['list', '--status', 'CONTACTED'])).text).toMatch(/Contactada Dos/);
      expect((await run(['list', '--status', 'CONTACTED'])).text).not.toMatch(/Pendiente Uno/);
      const failed = (await run(['list', '--notification', 'FAILED'])).text;
      expect(failed).toContain('Fallida Tres');
      expect(failed).toContain('Cotizaciones: 1');
    });

    it('filtra por producto, servicio y fechas (en hora de Colombia)', async () => {
      const category = await insertCategory(admin);
      const product = await insertProduct(admin, category, { slug: 'bumper-ejemplo', name: 'Bumper ejemplo' });
      await insertLead(admin, { name: 'Con Producto', productId: product });
      await insertLead(admin, { name: 'Sin Producto' });
      expect((await run(['list', '--product', 'bumper-ejemplo'])).text).toContain('Cotizaciones: 1');

      await insertLead(admin, { name: 'De Ayer', createdAt: new Date('2026-12-01T15:00:00Z') });
      const day = (await run(['list', '--from', '2026-12-01', '--to', '2026-12-01'])).text;
      expect(day).toContain('De Ayer');
      expect(day).toContain('Cotizaciones: 1');
      // Las 23:30 de Bogotá del 1 de diciembre son las 04:30 UTC del 2: entran al día 1 de Colombia.
      await insertLead(admin, { name: 'Casi Medianoche', createdAt: new Date('2026-12-02T04:30:00Z') });
      expect((await run(['list', '--from', '2026-12-01', '--to', '2026-12-01'])).text).toContain('Casi Medianoche');
      expect((await run(['list', '--from', '2026-12-02', '--to', '2026-12-02'])).text).not.toContain('Casi Medianoche');
    });

    it('filtra por consentimiento comercial: vigente, no y retirado', async () => {
      await insertLead(admin, { name: 'Acepta Vigente', ...marketing('+573001111111') });
      await insertLead(admin, { name: 'Acepta Retirado', ...marketing('+573002222222', { marketingConsentWithdrawnAt: new Date() }) });
      await insertLead(admin, { name: 'No Acepta', phone: '+573003333333' });
      const yes = (await run(['list', '--marketing', 'yes'])).text;
      expect(yes).toContain('Acepta Vigente');
      expect(yes).not.toContain('Acepta Retirado');
      expect((await run(['list', '--marketing', 'withdrawn'])).text).toContain('Acepta Retirado');
      const no = (await run(['list', '--marketing', 'no'])).text;
      expect(no).toContain('No Acepta');
      expect(no).not.toContain('Acepta Vigente');
    });

    it('respeta --limit y rechaza valores inválidos', async () => {
      for (let i = 0; i < 5; i++) await insertLead(admin);
      expect((await run(['list', '--limit', '2'])).text).toContain('Cotizaciones: 2');
      for (const bad of [['--limit', '0'], ['--status', 'CERRADA'], ['--from', '01/12/2026'], ['--from', '2026-13-45'], ['--raro', 'x'], ['--status']]) {
        const result = await run(['list', ...bad]);
        expect(result.code, bad.join(' ')).toBe(1);
      }
    });

    it('show acepta el id completo o un prefijo único de 8 caracteres y muestra los consentimientos', async () => {
      const id = await insertLead(admin, { name: 'Detalle Ejemplo', email: 'detalle@example.com', message: 'Línea uno\nLínea dos', ...marketing('+573004444444') });
      for (const argument of [id, id.slice(0, 8)]) {
        const { code, text } = await run(['show', argument]);
        expect(code).toBe(0);
        expect(text).toContain(`Id: ${id}`);
        expect(text).toContain('Detalle Ejemplo');
        expect(text).toContain('detalle@example.com');
        expect(text).toContain('Línea dos');
        expect(text).toContain('Autorización de datos');
        expect(text).toContain('sí (vigente)');
      }
      expect((await run(['show', 'abc'])).code).toBe(1);
      expect((await run(['show', randomUUID()])).text).toContain('No hay ninguna cotización');
    });

    it('un prefijo ambiguo no elige al azar', async () => {
      await insertLead(admin, { id: '01234567-aaaa-7000-8000-000000000001' });
      await insertLead(admin, { id: '01234567-bbbb-7000-8000-000000000002' });
      const result = await run(['show', '01234567']);
      expect(result.code).toBe(1);
      expect(result.text).toContain('varias cotizaciones');
    });
  });

  describe('marcar como contactada', () => {
    it('cambia a CONTACTED y guarda la fecha, solo si se confirma', async () => {
      const id = await insertLead(admin);
      const denied = await run(['contact', id.slice(0, 8)], { answers: ['n'] });
      expect(denied.code).toBe(1);
      expect((await row(id)).status).toBe('PENDING');

      const ok = await run(['contact', id.slice(0, 8)], { answers: ['s'] });
      expect(ok.code).toBe(0);
      const after = await row(id);
      expect(after.status).toBe('CONTACTED');
      expect(after.contactedAt).toBeInstanceOf(Date);
    });

    it('no toca una que ya no está pendiente', async () => {
      const id = await insertLead(admin, { status: 'CONTACTED', contactedAt: new Date('2026-12-01T12:00:00Z') });
      const result = await run(['contact', id], { answers: [] });
      expect(result.code).toBe(1);
      expect(result.text).toContain('ya está CONTACTED');
      expect((await row(id)).contactedAt?.toISOString()).toBe('2026-12-01T12:00:00.000Z');
    });

    it('no cambia nada más de la cotización', async () => {
      const id = await insertLead(admin, { name: 'Intacta Ejemplo', message: 'Mensaje intacto' });
      const before = (await admin.query('SELECT * FROM "Lead" WHERE id = $1', [id])).rows[0] as Record<string, unknown>;
      await run(['contact', id], { answers: ['s'] });
      const after = (await admin.query('SELECT * FROM "Lead" WHERE id = $1', [id])).rows[0] as Record<string, unknown>;
      const changed = Object.keys(after).filter((key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]));
      expect(changed.sort()).toEqual(['contactedAt', 'status', 'updatedAt']);
    });
  });

  describe('retiro del consentimiento comercial', () => {
    it('registra la fecha en todas las cotizaciones vigentes de ese teléfono y en ninguna otra', async () => {
      const a = await insertLead(admin, marketing('+573105550000', { dedupeHash: 'a'.repeat(64) }));
      const b = await insertLead(admin, marketing('+573105550000', { dedupeHash: 'b'.repeat(64) }));
      const noMarketing = await insertLead(admin, { phone: '+573105550000', dedupeHash: 'c'.repeat(64) });
      const other = await insertLead(admin, marketing('+573109990000', { dedupeHash: 'd'.repeat(64) }));

      // Acepta espacios y el prefijo +57.
      const result = await run(['withdraw-marketing', '+57 310 555 0000'], { answers: ['s'] });
      expect(result.code).toBe(0);
      expect(result.text).toContain('2 cotización(es)');
      expect((await row(a)).marketingConsentWithdrawnAt).toBeInstanceOf(Date);
      expect((await row(b)).marketingConsentWithdrawnAt).toBeInstanceOf(Date);
      expect((await row(noMarketing)).marketingConsentWithdrawnAt).toBeNull();
      expect((await row(other)).marketingConsentWithdrawnAt).toBeNull();
    });

    it('no borra la cotización ni toca la autorización de datos ni el consentimiento original', async () => {
      const id = await insertLead(admin, marketing('+573105550000'));
      const before = (await admin.query('SELECT * FROM "Lead" WHERE id = $1', [id])).rows[0] as Record<string, unknown>;
      await run(['withdraw-marketing', '3105550000'], { answers: ['s'] });
      const after = (await admin.query('SELECT * FROM "Lead" WHERE id = $1', [id])).rows[0] as Record<string, unknown>;
      const changed = Object.keys(after).filter((key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]));
      expect(changed.sort()).toEqual(['marketingConsentWithdrawnAt', 'updatedAt']);
      expect(after['marketingConsent']).toBe(true);
      expect(after['consentAt']).toEqual(before['consentAt']);
    });

    it('sin confirmar no cambia nada; sin consentimiento vigente no hay nada que retirar', async () => {
      const id = await insertLead(admin, marketing('+573105550000'));
      expect((await run(['withdraw-marketing', '3105550000'], { answers: ['n'] })).code).toBe(1);
      expect((await row(id)).marketingConsentWithdrawnAt).toBeNull();

      const none = await run(['withdraw-marketing', '3200000000']);
      expect(none.code).toBe(0);
      expect(none.text).toContain('no tiene consentimiento comercial vigente');
    });

    it('un teléfono inválido se rechaza', async () => {
      const result = await run(['withdraw-marketing', '12345']);
      expect(result.code).toBe(1);
      expect(result.text).toContain('El teléfono no es válido');
    });

    it('un retiro ya registrado no se vuelve a pisar con otra fecha', async () => {
      const withdrawnAt = new Date('2026-12-02T10:00:00Z');
      const id = await insertLead(admin, marketing('+573105550000', { marketingConsentWithdrawnAt: withdrawnAt }));
      const result = await run(['withdraw-marketing', '3105550000']);
      expect(result.text).toContain('no tiene consentimiento comercial vigente');
      expect((await row(id)).marketingConsentWithdrawnAt?.toISOString()).toBe(withdrawnAt.toISOString());
    });
  });

  describe('en una base que no es local (producción)', () => {
    const remote = { ADMIN_DATABASE_URL: 'postgresql://funtec_admin:clave-ficticia@db.ejemplo.com:5432/funtec' };

    it('contact y withdraw-marketing exigen escribir PRODUCCION', async () => {
      const id = await insertLead(admin, marketing('+573105550000'));
      const denied = await run(['contact', id], { answers: ['s'], env: remote });
      expect(denied.code).toBe(1);
      expect(denied.questions[0]).toContain('PRODUCCION');
      expect((await row(id)).status).toBe('PENDING');

      expect((await run(['contact', id], { answers: ['PRODUCCION'], env: remote })).code).toBe(0);
      expect((await row(id)).status).toBe('CONTACTED');
      expect((await run(['withdraw-marketing', '3105550000'], { answers: ['PRODUCCION'], env: remote })).code).toBe(0);
    });

    it('consultar no pregunta nada', async () => {
      await insertLead(admin);
      const result = await run(['list'], { env: remote });
      expect(result.code).toBe(0);
      expect(result.text).toContain('NO LOCAL (producción)');
      expect(result.questions).toEqual([]);
    });
  });

  describe('lo que NO existe', () => {
    it('no hay comandos para cerrar, borrar o editar cotizaciones', async () => {
      const id = await insertLead(admin);
      for (const command of ['close', 'delete', 'update', 'edit', 'export', 'claim', 'requeue']) {
        const result = await run([command, id]);
        expect(result.code, command).toBe(2);
        expect(result.text).toContain('Uso: npm run leads');
      }
      expect(await row(id)).toMatchObject({ status: 'PENDING' });
    });

    it('sin comando muestra la ayuda', async () => {
      expect((await run([])).code).toBe(2);
      expect((await run(['show'])).code).toBe(2);
      expect((await run(['contact', 'a', 'b'])).code).toBe(2);
    });
  });

  it('parseFilters usa 20 como límite por defecto y acepta fechas válidas', () => {
    expect(parseFilters([]).limit).toBe(20);
    const filters = parseFilters(['--from', '2026-12-01', '--to', '2026-12-01']);
    expect(filters.to!.getTime() - filters.from!.getTime()).toBe(24 * 60 * 60 * 1000);
  });
});
