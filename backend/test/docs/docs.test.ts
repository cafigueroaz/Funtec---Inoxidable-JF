import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp, DOCS_PATH } from '../../src/app.js';
import { createDocsHandler } from '../../src/docs/index.js';
import { buildOpenApiDocument } from '../../src/docs/openapi.js';
import { LeadInputSchema } from '../../src/modules/leads/leads.schemas.js';
import { testConfig } from '../helpers.js';

type Operation = {
  responses: Record<string, { content?: { 'application/json': { schema: Schema } } }>;
  requestBody?: { content: { 'application/json': { schema: Schema; example: unknown } } };
};
type Schema = { properties?: Record<string, Schema & { items?: Schema }>; items?: Schema; required?: string[] };
type Doc = {
  openapi: string;
  paths: Record<string, Record<string, Operation>>;
  components?: { schemas?: Record<string, unknown> };
};

const doc = buildOpenApiDocument() as unknown as Doc;

const EXPECTED_ROUTES = [
  'get /categories',
  'get /gallery',
  'get /health',
  'get /products',
  'get /products/{slug}',
  'get /services',
  'post /leads',
];

describe('documento OpenAPI', () => {
  it('es OpenAPI 3.1 y documenta exactamente los 7 endpoints de la v1', () => {
    expect(doc.openapi).toBe('3.1.0');
    const routes = Object.entries(doc.paths).flatMap(([path, methods]) => Object.keys(methods).map((method) => `${method} ${path}`));
    expect(routes.sort()).toStrictEqual([...EXPECTED_ROUTES].sort());
  });

  it('no documenta PUT, PATCH ni DELETE', () => {
    const methods = Object.values(doc.paths).flatMap((item) => Object.keys(item));
    for (const forbidden of ['put', 'patch', 'delete']) expect(methods).not.toContain(forbidden);
  });

  it('el cuerpo de POST /leads sale del mismo esquema que valida la API (no se desvía)', () => {
    const body = doc.paths['/leads']?.['post']?.requestBody?.content['application/json'].schema;
    expect(Object.keys(body?.properties ?? {}).sort()).toStrictEqual(Object.keys(LeadInputSchema.shape).sort());
    expect([...(body?.required ?? [])].sort()).toStrictEqual(['acceptedPolicy', 'message', 'name', 'phone', 'policyVersion']);
  });

  it('las salidas del catálogo no documentan ids, estados ni fechas internas', () => {
    const internal = ['id', 'status', 'createdAt', 'updatedAt', 'sortOrder', 'categoryId', 'productId', 'dedupeHash'];
    const itemsOf = (path: string): Schema | undefined =>
      doc.paths[path]?.['get']?.responses['200']?.content?.['application/json'].schema.properties?.['data']?.items;
    for (const path of ['/categories', '/services', '/gallery', '/products']) {
      const keys = Object.keys(itemsOf(path)?.properties ?? {});
      expect(keys.length, path).toBeGreaterThan(0);
      for (const field of internal) expect(keys, `${path}.${field}`).not.toContain(field);
    }
  });

  it('la respuesta 201 de /leads no documenta un id', () => {
    const received = JSON.stringify(doc.paths['/leads']?.['post']?.responses['201']);
    expect(received).toContain('received');
    expect(received).not.toMatch(/"id"|leadId/);
  });

  it('no se filtra ningún campo "id" de metadatos al documento', () => {
    expect(JSON.stringify(doc)).not.toMatch(/"id":"/);
  });

  it('el ejemplo del cuerpo de /leads es válido y ficticio', () => {
    const example = doc.paths['/leads']?.['post']?.requestBody?.content['application/json'].example;
    expect(LeadInputSchema.safeParse(example).success).toBe(true);
    expect(JSON.stringify(example)).toContain('example.com');
  });
});

describe('manejador de la documentación en desarrollo', () => {
  const app = createApp(testConfig({ nodeEnv: 'development', swaggerEnabled: true }), { docsHandler: createDocsHandler() });

  it('sirve Swagger UI en /api/v1/docs/ con su propia CSP y sin scripts en línea', async () => {
    const res = await request(app).get(`${DOCS_PATH}/`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    // Todos los <script> cargan un archivo (src): si hubiera uno en línea, la CSP lo bloquearía.
    for (const tag of res.text.match(/<script\b[^>]*>/g) ?? []) expect(tag).toContain('src=');
  });

  it('sin la barra final redirige a /api/v1/docs/', async () => {
    const res = await request(app).get(DOCS_PATH);
    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe(`${DOCS_PATH}/`);
  });

  it('entrega el documento en /api/v1/docs/openapi.json', async () => {
    const res = await request(app).get(`${DOCS_PATH}/openapi.json`);
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
  });

  it('el resto de la API conserva el helmet general', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(String(res.headers['content-security-policy'])).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('createApp y la documentación', () => {
  it('se niega a montar la documentación con NODE_ENV=production', () => {
    expect(() => createApp(testConfig({ nodeEnv: 'production' }), { docsHandler: createDocsHandler() })).toThrow(/production/);
  });

  it('sin docsHandler, /api/v1/docs responde 404 aunque la configuración diga swaggerEnabled', async () => {
    const app = createApp(testConfig({ nodeEnv: 'development', swaggerEnabled: true }));
    const res = await request(app).get(`${DOCS_PATH}/`);
    expect(res.status).toBe(404);
  });
});
