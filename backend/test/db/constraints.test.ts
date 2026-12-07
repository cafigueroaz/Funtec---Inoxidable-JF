import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminPool, insertCategory, insertLead, insertProduct, insertRow, resetDatabase } from './helpers.js';

const CHECK = /violates check constraint/i;

describe('restricciones de la base (CHECK y llaves foráneas)', () => {
  let db: pg.Pool;
  beforeAll(() => {
    db = adminPool();
  });
  afterAll(() => db.end());
  beforeEach(() => resetDatabase(db));

  describe('CHECK', () => {
    it('un producto necesita al menos un material', async () => {
      const categoryId = await insertCategory(db);
      await expect(insertProduct(db, categoryId, { materials: [] })).rejects.toThrow(CHECK);
      await expect(insertProduct(db, categoryId, { materials: ['ALUMINUM'] })).resolves.toBeTruthy();
    });

    it.each(['Con Mayúscula', 'con espacio', 'con_guion_bajo', '-empieza', 'termina-', 'doble--guion', ''])(
      'rechaza el slug inválido %j',
      async (slug) => {
        await expect(insertCategory(db, { slug })).rejects.toThrow(CHECK);
      },
    );

    it('acepta un slug válido', async () => {
      await expect(insertCategory(db, { slug: 'cajas-de-herramientas' })).resolves.toBeTruthy();
    });

    it('rechaza un orden negativo', async () => {
      await expect(insertCategory(db, { sortOrder: -1 })).rejects.toThrow(CHECK);
    });

    it('rechaza imágenes con medidas no positivas', async () => {
      const productId = await insertProduct(db, await insertCategory(db));
      const image = { id: randomUUID(), productId, publicId: 'ejemplo/x', alt: 'x', updatedAt: new Date() };
      await expect(insertRow(db, 'ProductImage', { ...image, width: 0, height: 10 })).rejects.toThrow(CHECK);
      await expect(insertRow(db, 'ProductImage', { ...image, id: randomUUID(), width: 10, height: 10 })).resolves.toBeTruthy();
    });

    it.each([-1, 6])('rechaza notificationAttempts = %i', async (attempts) => {
      await expect(insertLead(db, { notificationAttempts: attempts })).rejects.toThrow(CHECK);
    });

    it.each([0, 5])('acepta notificationAttempts = %i', async (attempts) => {
      await expect(insertLead(db, { notificationAttempts: attempts })).resolves.toBeTruthy();
    });

    describe('consentimiento comercial (B)', () => {
      it('sin consentimiento: sin fecha ni versión', async () => {
        await expect(insertLead(db, { marketingConsent: false })).resolves.toBeTruthy();
      });

      it('con consentimiento: fecha y versión juntas', async () => {
        await expect(
          insertLead(db, { marketingConsent: true, marketingConsentAt: new Date(), marketingPolicyVersion: 'prueba-1' }),
        ).resolves.toBeTruthy();
      });

      it.each([
        ['true sin fecha ni versión', { marketingConsent: true }],
        ['true con fecha pero sin versión', { marketingConsent: true, marketingConsentAt: new Date() }],
        ['true con versión pero sin fecha', { marketingConsent: true, marketingPolicyVersion: 'prueba-1' }],
        ['false con fecha', { marketingConsent: false, marketingConsentAt: new Date() }],
        ['false con versión', { marketingConsent: false, marketingPolicyVersion: 'prueba-1' }],
      ])('rechaza %s', async (_name, values) => {
        await expect(insertLead(db, values)).rejects.toThrow(CHECK);
      });
    });
  });

  describe('llaves foráneas', () => {
    it('Restrict: no se borra una categoría con productos', async () => {
      const categoryId = await insertCategory(db);
      await insertProduct(db, categoryId);
      await expect(db.query('DELETE FROM "Category" WHERE id = $1', [categoryId])).rejects.toThrow(/violates RESTRICT setting of foreign key constraint/i);
    });

    it('Cascade: al borrar un producto se borran sus imágenes', async () => {
      const productId = await insertProduct(db, await insertCategory(db));
      await insertRow(db, 'ProductImage', {
        id: randomUUID(), productId, publicId: 'ejemplo/x', width: 10, height: 10, alt: 'x', updatedAt: new Date(),
      });
      await db.query('DELETE FROM "Product" WHERE id = $1', [productId]);
      const { rows } = await db.query('SELECT count(*)::int AS n FROM "ProductImage"');
      expect(rows[0]?.n).toBe(0);
    });

    it('SetNull: al borrar un producto, la galería y los leads quedan sin producto', async () => {
      const productId = await insertProduct(db, await insertCategory(db));
      const galleryId = await insertRow(db, 'GalleryItem', {
        id: randomUUID(), productId, publicId: 'ejemplo/g', width: 10, height: 10, alt: 'x', updatedAt: new Date(),
      });
      const leadId = await insertLead(db, { productId });

      await db.query('DELETE FROM "Product" WHERE id = $1', [productId]);

      const gallery = await db.query('SELECT "productId" FROM "GalleryItem" WHERE id = $1', [galleryId]);
      const lead = await db.query('SELECT "productId" FROM "Lead" WHERE id = $1', [leadId]);
      expect(gallery.rows[0]).toEqual({ productId: null });
      expect(lead.rows[0]).toEqual({ productId: null });
    });

    it('SetNull: al borrar un servicio, el lead queda sin servicio', async () => {
      const serviceId = await insertRow(db, 'Service', {
        id: randomUUID(), slug: 'servicio-prueba', name: 'Servicio', seoTitle: 'Servicio',
        metaDescription: 'Servicio', summary: 'Servicio', description: 'Servicio', updatedAt: new Date(),
      });
      const leadId = await insertLead(db, { serviceId });
      await db.query('DELETE FROM "Service" WHERE id = $1', [serviceId]);
      const { rows } = await db.query('SELECT "serviceId" FROM "Lead" WHERE id = $1', [leadId]);
      expect(rows[0]).toEqual({ serviceId: null });
    });
  });
});
