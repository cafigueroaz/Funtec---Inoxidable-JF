import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/lib/logger.js';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { HONEYPOT_FIELD, LeadInputSchema } from '../../src/modules/leads/leads.schemas.js';
import { createLead, DEDUPE_WINDOW_MS } from '../../src/modules/leads/leads.service.js';
import { adminPool, appPrisma, insertCategory, insertProduct, insertRow, resetDatabase } from '../db/helpers.js';
import { testConfig } from '../helpers.js';

const ORIGIN = 'https://www.inoxidablejf.com';
const POLICY = 'prueba-1';
const RECEIVED = { data: { status: 'received' } };

const validBody = (overrides: Record<string, unknown> = {}) => ({
  name: 'Cliente de prueba',
  phone: '300 123 4567',
  message: 'Quiero cotizar un bumper para mi tractomula',
  acceptedPolicy: true,
  policyVersion: POLICY,
  ...overrides,
});

describe('POST /api/v1/leads (PostgreSQL real, como funtec_app)', () => {
  let admin: pg.Pool;
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    admin = adminPool();
    prisma = appPrisma();
    // Límite alto: el de 15 por hora se prueba aparte, con su propia app.
    app = createApp(testConfig({ privacyPolicyVersion: POLICY }), {
      prisma,
      leadsRateLimit: { windowMs: 60_000, limit: 10_000 },
    });
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await admin.end();
  });
  beforeEach(() => resetDatabase(admin));

  const post = (body: unknown) => request(app).post('/api/v1/leads').send(body as object);
  const leads = async () => (await admin.query('SELECT * FROM "Lead" ORDER BY "createdAt"')).rows;

  describe('envío correcto', () => {
    it('responde 201 con la respuesta fija, sin id y sin caché', async () => {
      const res = await post(validBody());
      expect(res.status).toBe(201);
      expect(res.body).toStrictEqual(RECEIVED);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
    });

    it('guarda el lead con el teléfono normalizado, la notificación pendiente y los valores del servidor', async () => {
      const before = Date.now();
      await post(validBody({ email: 'cliente@example.com', vehicleBrand: 'Marca', vehicleModel: 'Modelo' }));
      const [lead] = await leads();
      expect(lead).toMatchObject({
        name: 'Cliente de prueba',
        phone: '+573001234567',
        email: 'cliente@example.com',
        vehicleBrand: 'Marca',
        vehicleModel: 'Modelo',
        message: 'Quiero cotizar un bumper para mi tractomula',
        policyVersion: POLICY,
        status: 'PENDING',
        notificationStatus: 'PENDING',
        notificationAttempts: 0,
        marketingConsent: false,
        marketingConsentAt: null,
        marketingPolicyVersion: null,
      });
      expect(lead.dedupeHash).toMatch(/^[0-9a-f]{64}$/);
      // La fecha de la autorización la puso el servidor, ahora.
      expect(Math.abs(lead.consentAt.getTime() - before)).toBeLessThan(10_000);
      expect(lead.notificationNextAt.getTime()).toBeLessThanOrEqual(Date.now());
    });

    it('marca y modelo del vehículo son opcionales: sin ellos se guarda igual', async () => {
      expect((await post(validBody())).status).toBe(201);
      const [lead] = await leads();
      expect(lead).toMatchObject({ vehicleBrand: null, vehicleModel: null, email: null });
    });

    it('los campos opcionales vacíos cuentan como ausentes', async () => {
      const res = await post(validBody({ email: '', vehicleBrand: '  ', vehicleModel: '', productSlug: '', serviceSlug: '' }));
      expect(res.status).toBe(201);
      expect(await leads()).toHaveLength(1);
    });

    it.each([
      ['3001234567', '+573001234567'],
      ['+57 300-123-4567', '+573001234567'],
      ['57 3001234567', '+573001234567'],
      ['601 234 5678', '+576012345678'],
    ])('normaliza el teléfono %j a %j', async (phone, expected) => {
      await post(validBody({ phone }));
      expect((await leads())[0]?.phone).toBe(expected);
    });

    it('limpia los textos: sin caracteres de control ni espacios de más; no convierte a HTML', async () => {
      await post(validBody({ name: '  Ana\u0000   María\r\n ', message: 'Hola <b>mundo</b>\u202E  &  más\n\n\n\nfin' }));
      const [lead] = await leads();
      expect(lead?.name).toBe('Ana María');
      expect(lead?.message).toBe('Hola <b>mundo</b> & más\n\nfin');
    });

    it('con producto o servicio publicado, queda enlazado', async () => {
      const categoryId = await insertCategory(admin, { status: 'PUBLISHED' });
      const productId = await insertProduct(admin, categoryId, { slug: 'bumper-uno', status: 'PUBLISHED' });
      const serviceId = await insertRow(admin, 'Service', {
        id: randomUUID(), slug: 'fabricacion', name: 'Fabricación', seoTitle: 'x', metaDescription: 'x',
        summary: 'x', description: 'x', status: 'PUBLISHED', updatedAt: new Date(),
      });
      expect((await post(validBody({ productSlug: 'bumper-uno' }))).status).toBe(201);
      expect((await post(validBody({ serviceSlug: 'fabricacion' }))).status).toBe(201);
      const rows = await leads();
      expect(rows.map((r) => [r.productId, r.serviceId])).toEqual([[productId, null], [null, serviceId]]);
    });
  });

  describe('autorización obligatoria y consentimiento comercial (dos cosas aparte)', () => {
    it('sin consentimiento comercial: se guarda y se notifica igual', async () => {
      for (const body of [validBody(), validBody({ acceptsMarketing: false })]) {
        await resetDatabase(admin);
        expect((await post(body)).status).toBe(201);
        const [lead] = await leads();
        expect(lead).toMatchObject({ marketingConsent: false, marketingConsentAt: null, marketingPolicyVersion: null, notificationStatus: 'PENDING' });
      }
    });

    it('con consentimiento comercial: el servidor guarda su fecha y la versión vigente, aparte de la autorización', async () => {
      await post(validBody({ acceptsMarketing: true }));
      const [lead] = await leads();
      expect(lead).toMatchObject({ marketingConsent: true, marketingPolicyVersion: POLICY, policyVersion: POLICY });
      expect(lead?.marketingConsentAt).toBeInstanceOf(Date);
      expect(lead?.consentAt).toBeInstanceOf(Date);
    });

    it.each([
      ['acceptedPolicy en false', { acceptedPolicy: false }],
      ['acceptedPolicy como texto', { acceptedPolicy: 'true' }],
      ['acceptedPolicy ausente', { acceptedPolicy: undefined }],
      ['policyVersion ausente', { policyVersion: undefined }],
    ])('400 y no se guarda nada: %s', async (_name, change) => {
      const res = await post(validBody(change));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await leads()).toHaveLength(0);
    });

    it('una política de otra versión (página en caché) → 400 con un mensaje para recargar', async () => {
      const res = await post(validBody({ policyVersion: 'version-vieja' }));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('POLICY_VERSION_MISMATCH');
      expect(res.body.error.message).toMatch(/Recarga/);
      expect(await leads()).toHaveLength(0);
    });

    it('acceptsMarketing debe ser booleano', async () => {
      expect((await post(validBody({ acceptsMarketing: 'si' }))).status).toBe(400);
    });
  });

  describe('esquema estricto', () => {
    it.each(['consentAt', 'createdAt', 'updatedAt', 'status', 'id', 'dedupeHash', 'notificationStatus', 'contactedAt', 'marketingConsentAt', 'productId'])(
      'rechaza el campo %s que manda el navegador',
      async (field) => {
        const res = await post(validBody({ [field]: field === 'status' ? 'CONTACTED' : '2020-01-01T00:00:00.000Z' }));
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
        expect(await leads()).toHaveLength(0);
      },
    );
  });

  describe('validación de entrada', () => {
    it.each([
      ['nombre de un carácter', { name: 'A' }],
      ['nombre vacío', { name: '   ' }],
      ['nombre demasiado largo', { name: 'x'.repeat(101) }],
      ['sin nombre', { name: undefined }],
      ['teléfono inválido', { phone: '12345' }],
      ['teléfono de otro país', { phone: '+58 300 123 4567' }],
      ['sin teléfono', { phone: undefined }],
      ['correo inválido', { email: 'no-es-un-correo' }],
      ['correo demasiado largo', { email: `${'a'.repeat(250)}@x.co` }],
      ['marca demasiado larga', { vehicleBrand: 'x'.repeat(61) }],
      ['modelo demasiado largo', { vehicleModel: 'x'.repeat(61) }],
      ['mensaje demasiado corto', { message: 'hola' }],
      ['mensaje demasiado largo', { message: 'x'.repeat(2001) }],
      ['sin mensaje', { message: undefined }],
      ['tres enlaces en el mensaje', { message: 'mira https://a.example https://b.example y www.c.example' }],
      ['producto y servicio a la vez', { productSlug: 'a', serviceSlug: 'b' }],
      ['slug de producto mal formado', { productSlug: 'Con Mayúscula' }],
      ['campo con tipo equivocado', { name: 123 }],
    ])('400: %s', async (_name, change) => {
      const res = await post(validBody(change));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await leads()).toHaveLength(0);
    });

    it('el error de validación lista solo los campos inválidos y nunca los valores enviados', async () => {
      const res = await post(validBody({ phone: '12345-SECRETO', email: 'malo-SECRETO' }));
      expect(res.status).toBe(400);
      expect(res.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['email', 'phone']);
      expect(res.text).not.toContain('SECRETO');
    });

    it('acepta hasta 2 enlaces en el mensaje', async () => {
      expect((await post(validBody({ message: 'mira https://a.example y https://b.example gracias' }))).status).toBe(201);
    });

    it('acepta los límites exactos de longitud', async () => {
      const res = await post(validBody({ name: 'x'.repeat(100), message: 'x'.repeat(2000), vehicleBrand: 'x'.repeat(60) }));
      expect(res.status).toBe(201);
    });

    it('producto o servicio que no existe o no está publicado → 400 en ese campo', async () => {
      const categoryId = await insertCategory(admin, { status: 'PUBLISHED' });
      await insertProduct(admin, categoryId, { slug: 'borrador', status: 'DRAFT' });
      await insertProduct(admin, categoryId, { slug: 'archivado', status: 'ARCHIVED' });
      for (const [field, slug] of [['productSlug', 'borrador'], ['productSlug', 'archivado'], ['productSlug', 'no-existe'], ['serviceSlug', 'no-existe']]) {
        const res = await post(validBody({ [field as string]: slug }));
        expect(res.status, `${field}=${slug}`).toBe(400);
        expect(res.body.error.details).toEqual([{ field, message: 'no existe o no está disponible' }]);
      }
      expect(await leads()).toHaveLength(0);
    });

    it('JSON roto, cuerpo grande o tipo de contenido equivocado → 400 con el formato de error', async () => {
      const broken = await request(app).post('/api/v1/leads').set('Content-Type', 'application/json').send('{"name": ');
      expect(broken.status).toBe(400);
      expect(broken.body.error.code).toBe('INVALID_JSON');

      const big = await post(validBody({ message: 'x'.repeat(25_000) }));
      expect(big.status).toBe(400);
      expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');

      const wrongType = await request(app).post('/api/v1/leads').set('Content-Type', 'text/plain').send('name=Ana');
      expect(wrongType.status).toBe(400);
      expect(await leads()).toHaveLength(0);
    });

    it('la respuesta de error no incluye detalles técnicos ni de la base', async () => {
      const res = await post(validBody({ phone: 'x' }));
      expect(res.text).not.toMatch(/prisma|postgres|select |stack|\.ts/i);
    });
  });

  describe('honeypot', () => {
    it('lleno: responde 201 igual que un envío correcto y no guarda nada', async () => {
      const ok = await post(validBody());
      await resetDatabase(admin);
      const trap = await post(validBody({ [HONEYPOT_FIELD]: 'soy un bot' }));
      expect(trap.status).toBe(201);
      expect(trap.body).toStrictEqual(ok.body);
      expect(trap.headers['cache-control']).toBe('no-store');
      expect(await leads()).toHaveLength(0);
    });

    it('vacío no molesta: es un campo opcional', async () => {
      expect((await post(validBody({ [HONEYPOT_FIELD]: '' }))).status).toBe(201);
      expect(await leads()).toHaveLength(1);
    });

    it('con el honeypot lleno no se consulta el producto ni se compara la política', async () => {
      const res = await post(validBody({ [HONEYPOT_FIELD]: 'x', productSlug: 'no-existe', policyVersion: 'otra' }));
      expect(res.status).toBe(201);
    });
  });

  describe('duplicados (ventana de 30 minutos)', () => {
    it('el mismo envío dos veces: ambos 201, una sola cotización', async () => {
      const first = await post(validBody());
      const second = await post(validBody());
      expect(second.status).toBe(201);
      expect(second.body).toStrictEqual(first.body);
      expect(await leads()).toHaveLength(1);
    });

    it('el duplicado ignora mayúsculas, espacios y el formato del teléfono', async () => {
      await post(validBody());
      await post(validBody({ phone: '+57 3001234567', message: '  QUIERO cotizar  un BUMPER para mi tractomula ' }));
      expect(await leads()).toHaveLength(1);
    });

    it.each([
      ['otro teléfono', { phone: '3001234568' }],
      ['otro mensaje', { message: 'Quiero cotizar dos bumpers' }],
      ['marcar la casilla comercial', { acceptsMarketing: true }],
    ])('%s NO es un duplicado', async (_name, change) => {
      await post(validBody());
      await post(validBody(change));
      expect(await leads()).toHaveLength(2);
    });

    it('otro producto no es un duplicado', async () => {
      const categoryId = await insertCategory(admin, { status: 'PUBLISHED' });
      await insertProduct(admin, categoryId, { slug: 'uno', status: 'PUBLISHED' });
      await insertProduct(admin, categoryId, { slug: 'dos', status: 'PUBLISHED' });
      await post(validBody({ productSlug: 'uno' }));
      await post(validBody({ productSlug: 'dos' }));
      await post(validBody({ productSlug: 'dos' }));
      expect(await leads()).toHaveLength(2);
    });

    it('pasada la ventana de 30 minutos, el mismo envío vuelve a guardarse', async () => {
      const input = LeadInputSchema.parse(validBody());
      const start = new Date();
      const first = await createLead(prisma, input, POLICY, start);
      const inside = await createLead(prisma, input, POLICY, new Date(start.getTime() + DEDUPE_WINDOW_MS - 1_000));
      const outside = await createLead(prisma, input, POLICY, new Date(start.getTime() + DEDUPE_WINDOW_MS + 1_000));
      expect(first.created).toBe(true);
      expect(inside).toEqual({ leadId: first.leadId, created: false });
      expect(outside.created).toBe(true);
      expect(await leads()).toHaveLength(2);
    });

    it('10 envíos idénticos en paralelo dejan UNA cotización y UNA notificación pendiente', async () => {
      const responses = await Promise.all(Array.from({ length: 10 }, () => post(validBody())));
      expect(responses.map((r) => r.status)).toEqual(Array(10).fill(201));
      for (const r of responses) expect(r.body).toStrictEqual(RECEIVED);

      const rows = await leads();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ notificationStatus: 'PENDING', notificationAttempts: 0 });
    });

    it('20 envíos en paralelo de 4 personas distintas dejan exactamente 4', async () => {
      const bodies = Array.from({ length: 20 }, (_, i) => validBody({ phone: `30012345${60 + (i % 4)}` }));
      await Promise.all(bodies.map((b) => post(b)));
      expect(await leads()).toHaveLength(4);
    });
  });

  describe('Origin y rate limit', () => {
    it('un Origin que no está en la lista → 403 y no se guarda', async () => {
      const res = await request(app).post('/api/v1/leads').set('Origin', 'https://malo.example').send(validBody());
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(await leads()).toHaveLength(0);
    });

    it('un Origin permitido, o ninguno, pasa', async () => {
      expect((await request(app).post('/api/v1/leads').set('Origin', ORIGIN).send(validBody())).status).toBe(201);
      expect((await request(app).post('/api/v1/leads').send(validBody({ phone: '3001234568' }))).status).toBe(201);
    });

    it('el preflight CORS de un origen permitido responde sin guardar nada', async () => {
      const res = await request(app)
        .options('/api/v1/leads')
        .set('Origin', ORIGIN)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'Content-Type');
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
      expect(await leads()).toHaveLength(0);
    });

    it('el envío 16 de una misma IP en una hora → 429 con formato de error y sin caché', async () => {
      const limited = createApp(testConfig({ privacyPolicyVersion: POLICY }), { prisma });
      const agent = request(limited);
      for (let i = 0; i < 15; i++) {
        expect((await agent.post('/api/v1/leads').send(validBody())).status, `envío ${i + 1}`).toBe(201);
      }
      const res = await agent.post('/api/v1/leads').send(validBody());
      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('cambiar X-Forwarded-For no reinicia el conteo (trust proxy = 0)', async () => {
      const limited = createApp(testConfig({ privacyPolicyVersion: POLICY }), { prisma, leadsRateLimit: { windowMs: 60_000, limit: 3 } });
      const agent = request(limited);
      for (let i = 0; i < 3; i++) {
        await agent.post('/api/v1/leads').set('X-Forwarded-For', `203.0.113.${i + 1}`).send(validBody());
      }
      const res = await agent.post('/api/v1/leads').set('X-Forwarded-For', '198.51.100.99').send(validBody());
      expect(res.status).toBe(429);
    });

    it('los envíos inválidos también cuentan para el límite', async () => {
      const limited = createApp(testConfig({ privacyPolicyVersion: POLICY }), { prisma, leadsRateLimit: { windowMs: 60_000, limit: 2 } });
      const agent = request(limited);
      await agent.post('/api/v1/leads').send({});
      await agent.post('/api/v1/leads').send({});
      expect((await agent.post('/api/v1/leads').send(validBody())).status).toBe(429);
    });
  });

  describe('superficie', () => {
    it.each(['get', 'put', 'patch', 'delete'] as const)('%s /api/v1/leads responde 404', async (method) => {
      const res = await request(app)[method]('/api/v1/leads');
      expect(res.status).toBe(404);
    });

    it('no existe ninguna ruta para leer cotizaciones', async () => {
      await post(validBody());
      for (const path of ['/api/v1/leads/1', '/api/v1/leads/form-token', '/api/v1/leads/export']) {
        expect((await request(app).get(path)).status).toBe(404);
      }
    });
  });

  describe('logs', () => {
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

    it('registran el id, el resultado y el código de error, y ningún dato personal', async () => {
      const sink = capture();
      const logged = createApp(testConfig({ privacyPolicyVersion: POLICY }), {
        prisma,
        logger: createLogger('info', sink.stream),
        leadsRateLimit: { windowMs: 60_000, limit: 2 },
      });
      const agent = request(logged);
      const body = validBody({
        name: 'NOMBRE-PRIVADO-XYZ',
        phone: '3105550101',
        email: 'privado-xyz@example.com',
        vehicleBrand: 'MARCA-PRIVADA-XYZ',
        message: 'MENSAJE-PRIVADO-XYZ para cotizar',
      });
      await agent.post('/api/v1/leads').send(body);
      await agent.post('/api/v1/leads').send(body); // duplicado
      await agent.post('/api/v1/leads').send({ ...body, phone: 'invalido-PRIVADO-XYZ' }); // 3.º: 429

      const logs = sink.read();
      const [lead] = await leads();
      expect(logs).toContain('lead received');
      expect(logs).toContain(`"leadId":"${lead?.id}"`);
      expect(logs).toContain('"result":"created"');
      expect(logs).toContain('"result":"duplicate"');
      expect(logs).not.toMatch(/PRIVAD[OA]-XYZ|3105550101|privado-xyz/);
    });

    it('un 429 se registra con la ruta y sin la IP', async () => {
      const sink = capture();
      const logged = createApp(testConfig({ privacyPolicyVersion: POLICY }), {
        prisma,
        logger: createLogger('info', sink.stream),
        leadsRateLimit: { windowMs: 60_000, limit: 1 },
      });
      const agent = request(logged);
      await agent.post('/api/v1/leads?utm=abc').send(validBody());
      await agent.post('/api/v1/leads?utm=abc').send(validBody());
      const logs = sink.read();
      expect(logs).toContain('rate limit exceeded');
      expect(logs).toContain('"route":"/api/v1/leads"');
      expect(logs).not.toMatch(/127\.0\.0\.1|::1|::ffff/);
      expect(logs).not.toContain('utm=abc');
    });
  });
});
