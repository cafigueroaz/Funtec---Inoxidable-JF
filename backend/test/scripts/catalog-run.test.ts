import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runLoadCatalog, type LoadCatalogDeps } from '../../scripts/lib/load-catalog-run.js';
import { readManifest } from '../../scripts/lib/manifest.js';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { adminPool, resetDatabase } from '../db/helpers.js';
import { adminPrisma, EXAMPLE_DIR, EXAMPLE_IMAGES, makePng, memoryStore, minimalFiles, tempCatalog, type MemoryStore, type TempCatalog } from './helpers.js';

const REPO_ROOT = path.resolve('..');

describe('scripts/load-catalog.ts (base funtec_test, sin Cloudinary real)', () => {
  let prisma: PrismaClient;
  let admin: pg.Pool;
  let stateDir: string;
  const temps: TempCatalog[] = [];

  beforeAll(() => {
    prisma = adminPrisma();
    admin = adminPool();
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await admin.end();
  });
  beforeEach(async () => {
    await resetDatabase(admin);
    stateDir = await mkdtemp(path.join(os.tmpdir(), 'funtec-estado-'));
  });
  afterEach(async () => {
    await rm(stateDir, { recursive: true, force: true });
    while (temps.length) await temps.pop()!.cleanup();
  });

  type RunOptions = { answers?: string[]; store?: MemoryStore | null; env?: NodeJS.ProcessEnv; prismaOverride?: PrismaClient };
  async function run(argv: string[], options: RunOptions = {}) {
    const output: string[] = [];
    const questions: string[] = [];
    const answers = [...(options.answers ?? [])];
    const deps: LoadCatalogDeps = {
      env: { CATALOG_STATE_DIR: stateDir, ...options.env },
      ask: async (question) => {
        questions.push(question);
        const answer = answers.shift();
        if (answer === undefined) throw new Error(`Pregunta inesperada: ${question}`);
        return answer;
      },
      out: (line) => output.push(line),
      repoRoot: REPO_ROOT,
      prisma: options.prismaOverride ?? prisma,
      ...(options.store === null ? {} : { store: options.store ?? memoryStore() }),
    };
    const code = await runLoadCatalog(argv, deps);
    return { code, text: output.join('\n'), questions };
  }
  const example = ['--dir', EXAMPLE_DIR, '--images-dir', EXAMPLE_IMAGES];

  const counts = async () => {
    const { rows } = await admin.query<{ c: number; s: number; p: number; i: number; g: number }>(
      `SELECT (SELECT count(*) FROM "Category")::int AS c, (SELECT count(*) FROM "Service")::int AS s,
              (SELECT count(*) FROM "Product")::int AS p, (SELECT count(*) FROM "ProductImage")::int AS i,
              (SELECT count(*) FROM "GalleryItem")::int AS g`,
    );
    return rows[0]!;
  };
  const snapshot = async () =>
    JSON.stringify(
      (
        await Promise.all(
          ['Category', 'Service', 'Product', 'ProductImage', 'GalleryItem'].map((t) => admin.query(`SELECT * FROM "${t}" ORDER BY id`)),
        )
      ).map((r) => r.rows),
    );

  async function temp(files: Parameters<typeof tempCatalog>[0], images: Record<string, Buffer>) {
    const t = await tempCatalog(files, images);
    temps.push(t);
    return ['--dir', t.dir, '--images-dir', t.images];
  }

  it('el catálogo de ejemplo se carga completo y la segunda corrida no cambia nada', async () => {
    const store = memoryStore();
    const first = await run(example, { answers: ['s'], store });
    expect(first.code).toBe(0);
    expect(first.text).toContain('Base de datos: LOCAL');
    expect(await counts()).toEqual({ c: 2, s: 1, p: 4, i: 3, g: 2 });
    expect(store.uploaded).toHaveLength(4);

    const before = await snapshot();
    const second = await run(example, { store });
    expect(second.code).toBe(0);
    expect(second.text).toContain('Nada que cambiar.');
    expect(store.uploaded).toHaveLength(4); // no se volvió a subir nada
    expect(await snapshot()).toBe(before);
  });

  it('aplicar dos veces el mismo plan no duplica filas ni imágenes', async () => {
    const store = memoryStore();
    await run(example, { answers: ['s'], store });
    // Fuerza otra aplicación completa (sin comparar) para comprobar que los upsert son idempotentes.
    const { loadCatalog } = await import('../../scripts/lib/catalog-load.js');
    const { applyCatalog } = await import('../../scripts/lib/catalog-apply.js');
    const { buildPlan, readDbState } = await import('../../scripts/lib/catalog-plan.js');
    const loaded = await loadCatalog({ dir: EXAMPLE_DIR, imagesDir: EXAMPLE_IMAGES });
    if (!loaded.ok) throw new Error('catálogo de ejemplo inválido');
    const plan = buildPlan(loaded.catalog, await readDbState(prisma));
    await applyCatalog({ prisma, catalog: loaded.catalog, plan, store, manifestPath: path.join(stateDir, 'm.json'), log: () => undefined });
    expect(await counts()).toEqual({ c: 2, s: 1, p: 4, i: 3, g: 2 });
  });

  it('--dry-run muestra el plan sin preguntar, subir ni escribir', async () => {
    const store = memoryStore();
    const result = await run([...example, '--dry-run'], { store });
    expect(result.code).toBe(0);
    expect(result.questions).toEqual([]);
    expect(result.text).toContain('Imágenes por subir a Cloudinary: 4');
    expect(result.text).toContain('--dry-run: no se cambió nada.');
    expect(store.uploaded).toEqual([]);
    expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
  });

  it('si no se confirma, no se sube ni se escribe nada', async () => {
    const store = memoryStore();
    for (const answer of ['', 'n', 'no', 'PRODUCCION']) {
      const result = await run(example, { answers: [answer], store });
      expect(result.code).toBe(1);
      expect(result.text).toContain('Cancelado');
    }
    expect(store.uploaded).toEqual([]);
    expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
  });

  describe('un archivo mal formado no cambia nada', () => {
    it.each([
      ['vacío', 'products'],
      ['con JSON roto', 'gallery'],
    ] as const)('archivo %s (%s.json)', async (_label, key) => {
      await run(example, { answers: ['s'] });
      const before = await snapshot();

      const files = minimalFiles();
      const args = await temp({ ...files, [key]: key === 'products' ? '' : '[{"alt":' }, { 'uno.png': makePng() });
      const store = memoryStore();
      const result = await run(args, { store });

      expect(result.code).toBe(1);
      expect(result.text).toContain('NO se cambió nada');
      expect(store.uploaded).toEqual([]);
      expect(await snapshot()).toBe(before);
    });

    it('una lista de productos recortada no archiva nada: lo que falta se reporta y se detiene', async () => {
      await run(example, { answers: ['s'] });
      const before = await snapshot();

      // Un catálogo válido pero con SOLO un producto: los otros tres existen en la base.
      const files = minimalFiles();
      files.categories.push({ slug: 'tanques', name: 'Tanques', status: 'PUBLISHED', sortOrder: 2 });
      const args = await temp(files, { 'uno.png': makePng() });
      const result = await run(args, { store: memoryStore() });

      expect(result.code).toBe(1);
      expect(result.text).toContain('NO están en el archivo');
      expect(result.text).toContain('producto: producto-ejemplo-1');
      expect(result.text).toContain('servicio: servicio-ejemplo');
      expect(result.text).toContain('Nada se cambió');
      expect(await snapshot()).toBe(before);
    });

    it('para retirar algo hay que archivarlo en el archivo; entonces sí se aplica', async () => {
      await run(example, { answers: ['s'] });
      const products = JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'products.json'), 'utf8')) as { slug: string; status: string }[];
      const archived = products.map((p) => (p.slug === 'producto-ejemplo-3' ? { ...p, status: 'ARCHIVED' } : p));
      const dir = await tempCatalog(
        {
          categories: JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'categories.json'), 'utf8')),
          services: JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'services.json'), 'utf8')),
          products: archived,
          gallery: JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'gallery.json'), 'utf8')),
        },
        {},
      );
      temps.push(dir);
      const result = await run(['--dir', dir.dir, '--images-dir', EXAMPLE_IMAGES], { answers: ['s'] });
      expect(result.code).toBe(0);
      const { rows } = await admin.query<{ status: string }>(`SELECT status FROM "Product" WHERE slug = 'producto-ejemplo-3'`);
      expect(rows[0]!.status).toBe('ARCHIVED');
    });
  });

  describe('imágenes que dejan de usarse', () => {
    it('no se borran al cargar: quedan en el manifiesto y se borran después con --cleanup-unused', async () => {
      const files = minimalFiles();
      files.products[0]!.images = [{ file: 'uno.png', alt: 'Uno' }, { file: 'dos.png', alt: 'Dos' }];
      const args = await temp(files, { 'uno.png': makePng(120, 90, 1), 'dos.png': makePng(120, 90, 2) });
      const store = memoryStore();
      expect((await run(args, { answers: ['s'], store })).code).toBe(0);
      expect(await counts()).toMatchObject({ i: 2 });

      // Se quita "dos.png" del producto.
      files.products[0]!.images = [{ file: 'uno.png', alt: 'Uno' }];
      const updated = await temp(files, { 'uno.png': makePng(120, 90, 1) });
      const result = await run(updated, { answers: ['s'], store });
      expect(result.code).toBe(0);
      expect(result.text).toContain('dejaron de usarse');
      expect(await counts()).toMatchObject({ i: 1 });
      expect(store.destroyed).toEqual([]);

      const manifest = await readManifest(path.join(stateDir, 'cloudinary-pendientes.json'));
      expect(manifest).toHaveLength(1);
      expect(manifest[0]).toMatchObject({ reason: 'unused' });
      const unusedId = manifest[0]!.publicId;

      const cleanup = await run(['--cleanup-unused'], { answers: ['s'], store });
      expect(cleanup.code).toBe(0);
      expect(cleanup.questions[0]).toContain('DESPUÉS de desplegar el frontend');
      expect(store.destroyed).toEqual([unusedId]);
      expect(await readManifest(path.join(stateDir, 'cloudinary-pendientes.json'))).toEqual([]);
    });

    it('--cleanup-unused no borra lo que la base volvió a usar', async () => {
      const files = minimalFiles();
      const args = await temp(files, { 'uno.png': makePng(120, 90, 1) });
      const store = memoryStore();
      await run(args, { answers: ['s'], store });
      const used = (await admin.query<{ publicId: string }>('SELECT "publicId" FROM "ProductImage"')).rows[0]!.publicId;
      await writeFile(path.join(stateDir, 'cloudinary-pendientes.json'), JSON.stringify([{ publicId: used, reason: 'unused', at: new Date().toISOString() }]));

      const result = await run(['--cleanup-unused'], { answers: [], store });
      expect(result.code).toBe(0);
      expect(result.text).toContain('se omite (la base la usa de nuevo)');
      expect(store.destroyed).toEqual([]);
    });

    it('si se responde que no, no se borra nada', async () => {
      await writeFile(path.join(stateDir, 'cloudinary-pendientes.json'), JSON.stringify([{ publicId: 'x/y', reason: 'unused', at: new Date().toISOString() }]));
      const store = memoryStore();
      const result = await run(['--cleanup-unused'], { answers: ['n'], store });
      expect(result.text).toContain('No se borró nada.');
      expect(store.destroyed).toEqual([]);
    });
  });

  describe('Cloudinary y PostgreSQL no comparten transacción', () => {
    const failingTransaction = (): PrismaClient =>
      new Proxy(prisma, {
        get(target, property) {
          if (property === '$transaction') return () => Promise.reject(new Error('fallo simulado de la base'));
          return Reflect.get(target, property) as unknown;
        },
      });

    it('si la base falla, se borran de Cloudinary las imágenes subidas en esa corrida y no queda nada escrito', async () => {
      const store = memoryStore();
      const result = await run(example, { answers: ['s'], store, prismaOverride: failingTransaction() });
      expect(result.code).toBe(1);
      expect(result.text).toContain('fallo simulado de la base');
      expect(store.uploaded).toHaveLength(4);
      expect([...store.destroyed].sort()).toEqual([...store.uploaded].sort());
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
    });

    it('si además no se pueden borrar, quedan en el manifiesto y --cleanup las borra después', async () => {
      const store = memoryStore();
      store.failDestroy = true;
      const result = await run(example, { answers: ['s'], store, prismaOverride: failingTransaction() });
      expect(result.code).toBe(1);
      expect(result.text).toContain('npm run catalog:load -- --cleanup');

      const manifest = await readManifest(path.join(stateDir, 'cloudinary-pendientes.json'));
      expect(manifest.map((entry) => entry.publicId).sort()).toEqual([...store.uploaded].sort());
      expect(manifest.every((entry) => entry.reason === 'rollback')).toBe(true);

      store.failDestroy = false;
      const cleanup = await run(['--cleanup'], { answers: ['s'], store });
      expect(cleanup.code).toBe(0);
      expect([...store.destroyed].sort()).toEqual([...store.uploaded].sort());
      expect(await readManifest(path.join(stateDir, 'cloudinary-pendientes.json'))).toEqual([]);
    });

    it('si una subida falla a la mitad, se borra lo subido (y la que quedó a medias) y no se escribe nada', async () => {
      const store = memoryStore();
      store.failUploadAt = 2;
      const result = await run(example, { answers: ['s'], store });
      expect(result.code).toBe(1);
      expect(store.uploaded).toHaveLength(2);
      expect(store.destroyed.length).toBeGreaterThanOrEqual(2);
      expect(store.uploaded.every((id) => store.destroyed.includes(id))).toBe(true);
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
    });

    it('si Cloudinary mide la imagen distinto que el archivo, no se escribe nada', async () => {
      const store = memoryStore();
      store.sizeOverride = { width: 10, height: 10 };
      const result = await run(example, { answers: ['s'], store });
      expect(result.code).toBe(1);
      expect(result.text).toContain('Cloudinary midió');
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
      expect(store.destroyed.length).toBeGreaterThanOrEqual(1);
    });

    it('una falla a mitad de la escritura en la base deshace TODA la transacción', async () => {
      // Se hace fallar la creación de la galería, que es lo ÚLTIMO que escribe la transacción: para entonces ya se
      // escribieron categorías, servicios y productos, y todo eso debe deshacerse.
      const store = memoryStore();
      const brokenPrisma = new Proxy(prisma, {
        get(target, property) {
          if (property === '$transaction') {
            return (callback: (tx: PrismaClient) => Promise<unknown>, options?: unknown) =>
              (target.$transaction as (cb: unknown, o?: unknown) => Promise<unknown>)(async (tx: PrismaClient) => {
                const wrapped = new Proxy(tx, {
                  get(t, p) {
                    if (p === 'galleryItem') {
                      return new Proxy(Reflect.get(t, p) as object, {
                        get(model, method) {
                          if (method === 'create') return () => Promise.reject(new Error('fallo simulado a mitad de la escritura'));
                          return Reflect.get(model, method) as unknown;
                        },
                      });
                    }
                    return Reflect.get(t, p) as unknown;
                  },
                });
                return callback(wrapped);
              }, options);
          }
          return Reflect.get(target, property) as unknown;
        },
      });
      const result = await run(example, { answers: ['s'], store, prismaOverride: brokenPrisma });
      expect(result.code).toBe(1);
      expect(result.text).toContain('fallo simulado a mitad de la escritura');
      // Categorías, servicios y productos ya se habían escrito dentro de la transacción: no debe quedar nada.
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
    });
  });

  describe('base que no es local (producción)', () => {
    const remote = { ADMIN_DATABASE_URL: 'postgresql://funtec_admin:clave-ficticia@db.ejemplo.com:5432/funtec' };

    it('exige escribir PRODUCCION: "s" no basta y la pregunta recuerda la copia de seguridad', async () => {
      const store = memoryStore();
      const denied = await run(example, { answers: ['s'], store, env: remote });
      expect(denied.code).toBe(1);
      expect(denied.text).toContain('NO LOCAL (producción)');
      expect(denied.questions[0]).toContain('copia de seguridad');
      expect(denied.questions[0]).toContain('PRODUCCION');
      expect(store.uploaded).toEqual([]);
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });

      const confirmed = await run(example, { answers: ['PRODUCCION'], store, env: remote });
      expect(confirmed.code).toBe(0);
      expect(confirmed.text).toContain('recompilar y desplegar el frontend');
      expect(await counts()).toMatchObject({ p: 4 });
    });

    it('--dry-run en producción no pregunta ni escribe', async () => {
      const result = await run([...example, '--dry-run'], { env: remote });
      expect(result.code).toBe(0);
      expect(result.questions).toEqual([]);
    });
  });

  describe('configuración', () => {
    it('sin credenciales de Cloudinary y con imágenes por subir, falla ANTES de preguntar o escribir', async () => {
      const result = await run(example, { store: null, answers: [] });
      expect(result.code).toBe(1);
      expect(result.text).toContain('CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET');
      expect(result.questions).toEqual([]);
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
    });

    it('sin imágenes nuevas no hace falta Cloudinary', async () => {
      await run(example, { answers: ['s'] });
      // Cambia solo un texto: no hay imágenes por subir.
      const products = JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'products.json'), 'utf8')) as { slug: string; name: string }[];
      products[0]!.name = 'Producto de ejemplo 1 (renombrado)';
      const t = await tempCatalog(
        {
          categories: JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'categories.json'), 'utf8')),
          services: JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'services.json'), 'utf8')),
          products,
          gallery: JSON.parse(await readFile(path.join(EXAMPLE_DIR, 'gallery.json'), 'utf8')),
        },
        {},
      );
      temps.push(t);
      const result = await run(['--dir', t.dir, '--images-dir', EXAMPLE_IMAGES], { store: null, answers: ['s'] });
      expect(result.code).toBe(0);
      const { rows } = await admin.query<{ name: string }>(`SELECT name FROM "Product" WHERE slug = 'producto-ejemplo-1'`);
      expect(rows[0]!.name).toBe('Producto de ejemplo 1 (renombrado)');
    });

    it('el manifiesto no puede quedar dentro del repositorio', async () => {
      const result = await run(example, { answers: ['s'], env: { CATALOG_STATE_DIR: path.join(REPO_ROOT, 'estado') } });
      expect(result.code).toBe(1);
      expect(result.text).toContain('no puede estar dentro del repositorio');
      expect(await counts()).toEqual({ c: 0, s: 0, p: 0, i: 0, g: 0 });
    });

    it('opciones desconocidas o sin carpeta de fotos devuelven el código 2', async () => {
      expect((await run(['--borrar-todo'])).code).toBe(2);
      expect((await run(['--dir'])).code).toBe(2);
      expect((await run(['--dry-run', '--cleanup'])).code).toBe(2);
      const noImages = await run(['--dir', EXAMPLE_DIR]);
      expect(noImages.code).toBe(2);
      expect(noImages.text).toContain('CATALOG_IMAGES_DIR');
    });
  });
});
