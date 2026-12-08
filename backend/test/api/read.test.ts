import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { adminPool, appPrisma, insertCategory, insertProduct, insertRow, resetDatabase } from '../db/helpers.js';
import { testConfig } from '../helpers.js';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Recurso no encontrado' } };

describe('API de lectura del catálogo (PostgreSQL real, como funtec_app)', () => {
  let admin: pg.Pool;
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    admin = adminPool();
    prisma = appPrisma();
    app = createApp(testConfig(), { prisma });
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await admin.end();
  });
  beforeEach(() => resetDatabase(admin));

  /** Catálogo de prueba: lo publicado y, a propósito, lo que NO debe verse. */
  async function seedCatalog() {
    const bumpers = await insertCategory(admin, { slug: 'bumpers', name: 'Bumpers', status: 'PUBLISHED', sortOrder: 1 });
    const tanques = await insertCategory(admin, { slug: 'tanques', name: 'Tanques', status: 'PUBLISHED', sortOrder: 2 });
    const borrador = await insertCategory(admin, { slug: 'borrador', name: 'Borrador', status: 'DRAFT' });

    const p1 = await insertProduct(admin, bumpers, { slug: 'bumper-uno', name: 'Bumper uno', status: 'PUBLISHED', sortOrder: 1 });
    await insertProduct(admin, bumpers, {
      slug: 'bumper-dos',
      name: 'Bumper dos',
      status: 'PUBLISHED',
      sortOrder: 2,
      materials: ['STAINLESS_STEEL', 'PAINTED_IRON'],
      description: 'Descripción larga del bumper dos',
    });
    await insertProduct(admin, tanques, { slug: 'tanque-uno', name: 'Tanque uno', status: 'PUBLISHED', sortOrder: 3 });
    await insertProduct(admin, bumpers, { slug: 'bumper-borrador', status: 'DRAFT' });
    await insertProduct(admin, bumpers, { slug: 'bumper-archivado', status: 'ARCHIVED' });
    const pDraftCategory = await insertProduct(admin, borrador, { slug: 'en-categoria-borrador', status: 'PUBLISHED' });

    // Imágenes del primer producto, en orden inverso al de inserción.
    for (const [order, alt] of [[2, 'segunda'], [1, 'primera']] as const) {
      await insertRow(admin, 'ProductImage', {
        id: randomUUID(), productId: p1, publicId: `ejemplo/${alt}`, width: 1200, height: 900, alt, sortOrder: order, updatedAt: new Date(),
      });
    }

    await insertRow(admin, 'Service', {
      id: randomUUID(), slug: 'fabricacion', name: 'Fabricación', seoTitle: 'Fabricación', metaDescription: 'Fabricación',
      summary: 'Resumen', description: 'Descripción', status: 'PUBLISHED', sortOrder: 1, updatedAt: new Date(),
    });
    await insertRow(admin, 'Service', {
      id: randomUUID(), slug: 'servicio-borrador', name: 'Borrador', seoTitle: 'x', metaDescription: 'x',
      summary: 'x', description: 'x', status: 'DRAFT', updatedAt: new Date(),
    });

    await insertRow(admin, 'GalleryItem', {
      id: randomUUID(), productId: p1, publicId: 'ejemplo/g1', width: 800, height: 600, alt: 'Foto 1', status: 'PUBLISHED', sortOrder: 1, updatedAt: new Date(),
    });
    await insertRow(admin, 'GalleryItem', {
      id: randomUUID(), productId: pDraftCategory, publicId: 'ejemplo/g2', width: 800, height: 600, alt: 'Foto 2', status: 'PUBLISHED', sortOrder: 2, updatedAt: new Date(),
    });
    await insertRow(admin, 'GalleryItem', {
      id: randomUUID(), productId: await insertProduct(admin, bumpers, { slug: 'p-borrador-galeria', status: 'DRAFT' }),
      publicId: 'ejemplo/g3', width: 800, height: 600, alt: 'Foto 3', status: 'PUBLISHED', sortOrder: 3, updatedAt: new Date(),
    });
    await insertRow(admin, 'GalleryItem', {
      id: randomUUID(), publicId: 'ejemplo/g4', width: 800, height: 600, alt: 'Foto 4', status: 'PUBLISHED', sortOrder: 4, updatedAt: new Date(),
    });
    await insertRow(admin, 'GalleryItem', {
      id: randomUUID(), publicId: 'ejemplo/oculta', width: 800, height: 600, alt: 'Oculta', status: 'DRAFT', updatedAt: new Date(),
    });
  }

  describe('GET /products', () => {
    it('lista solo lo publicado (con su categoría publicada), en orden, con paginación', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products');
      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { slug: string }) => p.slug)).toEqual(['bumper-uno', 'bumper-dos', 'tanque-uno']);
      expect(res.body.meta).toEqual({ page: 1, limit: 12, total: 3, totalPages: 1 });
    });

    it('cada producto trae exactamente los campos del contrato, con materiales e imágenes en orden', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products');
      const [first, second] = res.body.data;
      expect(Object.keys(first).sort()).toEqual(
        ['category', 'images', 'materials', 'metaDescription', 'name', 'seoTitle', 'slug', 'summary'].sort(),
      );
      expect(first.category).toEqual({ slug: 'bumpers', name: 'Bumpers' });
      expect(first.materials).toEqual(['STAINLESS_STEEL']);
      expect(first.images.map((i: { alt: string }) => i.alt)).toEqual(['primera', 'segunda']);
      expect(Object.keys(first.images[0]).sort()).toEqual(['alt', 'height', 'publicId', 'width']);
      expect(second.materials).toEqual(['STAINLESS_STEEL', 'PAINTED_IRON']);
    });

    it('no expone ids, estados, fechas ni campos internos', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products');
      expect(res.text).not.toMatch(UUID);
      for (const forbidden of ['"id"', 'status', 'createdAt', 'updatedAt', 'sortOrder', 'categoryId', 'DRAFT', 'ARCHIVED']) {
        expect(res.text).not.toContain(forbidden);
      }
    });

    it('pagina con page y limit', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products?page=2&limit=2');
      expect(res.status).toBe(200);
      expect(res.body.data.map((p: { slug: string }) => p.slug)).toEqual(['tanque-uno']);
      expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
    });

    it('una página fuera de rango devuelve la lista vacía, no un error', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products?page=9');
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(3);
    });

    it('filtra por categoría', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products?category=tanques');
      expect(res.body.data.map((p: { slug: string }) => p.slug)).toEqual(['tanque-uno']);
    });

    it('una categoría no publicada o inexistente no devuelve productos', async () => {
      await seedCatalog();
      for (const slug of ['borrador', 'no-existe']) {
        const res = await request(app).get(`/api/v1/products?category=${slug}`);
        expect(res.status).toBe(200);
        expect(res.body.data).toEqual([]);
      }
    });

    it.each([
      ['limit=51', 'el máximo es 50'],
      ['limit=0', ''],
      ['page=0', ''],
      ['page=-1', ''],
      ['page=abc', ''],
      ['page=1&page=2', ''],
      ['category=Con%20Mayúscula', ''],
      ['status=DRAFT', ''], // no existe ?status=
      ['sortOrder=1', ''],
      ['otro=1', ''],
    ])('rechaza con 400 la consulta ?%s', async (query) => {
      const res = await request(app).get(`/api/v1/products?${query}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /products/:slug', () => {
    it('devuelve el detalle de un producto publicado, con la descripción larga', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/products/bumper-dos');
      expect(res.status).toBe(200);
      expect(res.body.data.slug).toBe('bumper-dos');
      expect(res.body.data.description).toBe('Descripción larga del bumper dos');
      expect(Object.keys(res.body.data).sort()).toEqual(
        ['category', 'description', 'images', 'materials', 'metaDescription', 'name', 'seoTitle', 'slug', 'summary'].sort(),
      );
      expect(res.text).not.toMatch(UUID);
    });

    it.each(['bumper-borrador', 'bumper-archivado', 'en-categoria-borrador', 'no-existe'])(
      'responde 404 para %s',
      async (slug) => {
        await seedCatalog();
        const res = await request(app).get(`/api/v1/products/${slug}`);
        expect(res.status).toBe(404);
        expect(res.body).toStrictEqual(NOT_FOUND);
      },
    );

    it('rechaza con 400 un slug mal formado', async () => {
      const res = await request(app).get('/api/v1/products/Con_Mayuscula');
      expect(res.status).toBe(400);
    });
  });

  describe('GET /categories y GET /services', () => {
    it('categories: solo las publicadas, en orden y con los campos del contrato', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/categories');
      expect(res.status).toBe(200);
      expect(res.body.data.map((c: { slug: string }) => c.slug)).toEqual(['bumpers', 'tanques']);
      expect(Object.keys(res.body.data[0]).sort()).toEqual(['description', 'name', 'slug']);
      expect(res.text).not.toMatch(UUID);
    });

    it('services: solo los publicados y con los campos del contrato', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/services');
      expect(res.status).toBe(200);
      expect(res.body.data.map((s: { slug: string }) => s.slug)).toEqual(['fabricacion']);
      expect(Object.keys(res.body.data[0]).sort()).toEqual(
        ['description', 'metaDescription', 'name', 'seoTitle', 'slug', 'summary'].sort(),
      );
      expect(res.text).not.toMatch(UUID);
    });

    it('con la base vacía responden 200 con una lista vacía', async () => {
      expect((await request(app).get('/api/v1/categories')).body).toEqual({ data: [] });
      expect((await request(app).get('/api/v1/services')).body).toEqual({ data: [] });
    });
  });

  describe('GET /gallery', () => {
    it('lista lo publicado y solo menciona productos publicados', async () => {
      await seedCatalog();
      const res = await request(app).get('/api/v1/gallery');
      expect(res.status).toBe(200);
      expect(res.body.data.map((g: { publicId: string }) => g.publicId)).toEqual([
        'ejemplo/g1', 'ejemplo/g2', 'ejemplo/g3', 'ejemplo/g4',
      ]);
      // g1 → producto publicado; g2 (categoría borrador) sí está publicado; g3 → producto borrador; g4 → sin producto.
      expect(res.body.data.map((g: { productSlug: string | null }) => g.productSlug)).toEqual([
        'bumper-uno', 'en-categoria-borrador', null, null,
      ]);
      expect(Object.keys(res.body.data[0]).sort()).toEqual(['alt', 'height', 'productSlug', 'publicId', 'width']);
      expect(res.body.meta).toEqual({ page: 1, limit: 12, total: 4, totalPages: 1 });
      expect(res.text).not.toMatch(UUID);
    });

    it('pagina y rechaza parámetros desconocidos', async () => {
      await seedCatalog();
      const page = await request(app).get('/api/v1/gallery?limit=3&page=2');
      expect(page.body.data).toHaveLength(1);
      expect(page.body.meta).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
      expect((await request(app).get('/api/v1/gallery?status=DRAFT')).status).toBe(400);
      expect((await request(app).get('/api/v1/gallery?limit=51')).status).toBe(400);
    });
  });

  describe('superficie', () => {
    it.each(['/api/v1/products', '/api/v1/products/bumper-uno', '/api/v1/categories', '/api/v1/services', '/api/v1/gallery'])(
      'PUT, PATCH, DELETE y POST en %s responden 404',
      async (path) => {
        for (const method of ['put', 'patch', 'delete', 'post'] as const) {
          const res = await request(app)[method](path);
          expect(res.status, `${method} ${path}`).toBe(404);
          expect(res.body).toStrictEqual(NOT_FOUND);
        }
      },
    );

    it('ningún endpoint de lectura devuelve datos de cotizaciones', async () => {
      await seedCatalog();
      await insertRow(admin, 'Lead', {
        id: randomUUID(), name: 'NOMBRE-DE-CLIENTE', phone: '+573009998877', message: 'MENSAJE-DE-CLIENTE', consentAt: new Date(),
        policyVersion: 'prueba-1', dedupeHash: 'c'.repeat(64), updatedAt: new Date(),
      });
      for (const path of ['/api/v1/products', '/api/v1/categories', '/api/v1/services', '/api/v1/gallery', '/api/v1/leads']) {
        const res = await request(app).get(path);
        expect(res.text).not.toMatch(/NOMBRE-DE-CLIENTE|MENSAJE-DE-CLIENTE|573009998877/);
      }
    });
  });
});
