import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import type { ImageStore } from '../../scripts/lib/cloudinary.js';

// En local las variables salen de .env.admin; en CI ya vienen del entorno (mismo criterio que test/db).
try {
  process.loadEnvFile('.env.admin');
} catch {
  // sin archivo: se usa el entorno
}

export const EXAMPLE_DIR = path.resolve('data/catalog.example');
export const EXAMPLE_IMAGES = path.join(EXAMPLE_DIR, 'images');

/** Conexión de ADMINISTRACIÓN a funtec_test: los scripts locales usan este tipo de conexión. */
export function adminPrisma(): PrismaClient {
  const url = process.env['TEST_ADMIN_DATABASE_URL'];
  if (!url) throw new Error('Falta TEST_ADMIN_DATABASE_URL: las pruebas de scripts necesitan funtec_test (ver backend/.env.example)');
  return createPrismaClient(url);
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    let c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** PNG de un solo color. `seed` cambia el color, y con él el contenido y el hash. */
export function makePng(width = 120, height = 90, seed = 0): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + width * 3, (seed * 37) % 256);
  row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export type TempCatalog = { dir: string; images: string; cleanup: () => Promise<void> };

/** Carpeta temporal con los cuatro archivos del catálogo y las imágenes indicadas. */
export async function tempCatalog(
  files: { categories?: unknown; services?: unknown; products?: unknown; gallery?: unknown },
  images: Record<string, Buffer> = {},
): Promise<TempCatalog> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'funtec-catalogo-'));
  const dir = path.join(root, 'catalog');
  const imagesDir = path.join(root, 'images');
  await mkdir(dir, { recursive: true });
  await mkdir(imagesDir, { recursive: true });
  const names = { categories: 'categories.json', services: 'services.json', products: 'products.json', gallery: 'gallery.json' } as const;
  for (const [key, name] of Object.entries(names)) {
    const value = files[key as keyof typeof names];
    if (value !== undefined) await writeFile(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  }
  for (const [name, buffer] of Object.entries(images)) {
    await mkdir(path.dirname(path.join(imagesDir, name)), { recursive: true });
    await writeFile(path.join(imagesDir, name), buffer);
  }
  return { dir, images: imagesDir, cleanup: () => rm(root, { recursive: true, force: true }) };
}

export type MemoryStore = ImageStore & {
  uploaded: string[];
  destroyed: string[];
  failUploadAt?: number;
  failDestroy?: boolean;
  /** Medidas que devuelve Cloudinary; por defecto, las del archivo (se leen del PNG de prueba). */
  sizeOverride?: { width: number; height: number };
};

/** Almacén de imágenes en memoria: nada sale a internet. */
export function memoryStore(): MemoryStore {
  const store: MemoryStore = {
    uploaded: [],
    destroyed: [],
    async upload({ publicId, absPath }) {
      if (store.failUploadAt !== undefined && store.uploaded.length === store.failUploadAt) throw new Error('fallo simulado de Cloudinary');
      store.uploaded.push(publicId);
      if (store.sizeOverride) return store.sizeOverride;
      const { readFile } = await import('node:fs/promises');
      const buffer = await readFile(absPath);
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    },
    async destroy(publicId) {
      if (store.failDestroy) throw new Error('fallo simulado al borrar');
      store.destroyed.push(publicId);
    },
  };
  return store;
}

/** Catálogo mínimo válido con una categoría, un producto con imagen y un servicio. */
export function minimalFiles() {
  return {
    categories: [{ slug: 'bumpers', name: 'Bumpers', status: 'PUBLISHED', sortOrder: 1 }],
    services: [
      { slug: 'servicio-uno', name: 'Servicio uno', seoTitle: 'Servicio uno', metaDescription: 'Descripción.', summary: 'Resumen.', description: 'Texto.', status: 'PUBLISHED' },
    ],
    products: [
      {
        slug: 'producto-uno', name: 'Producto uno', seoTitle: 'Producto uno', metaDescription: 'Descripción.', summary: 'Resumen.',
        description: 'Texto.', categorySlug: 'bumpers', materials: ['STAINLESS_STEEL'], status: 'PUBLISHED', sortOrder: 1,
        images: [{ file: 'uno.png', alt: 'Producto uno' }],
      },
    ],
    gallery: [],
  };
}
