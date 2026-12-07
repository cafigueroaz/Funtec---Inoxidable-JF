import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';

// En local las variables salen de .env y .env.admin; en CI ya vienen del entorno.
for (const file of ['.env', '.env.admin']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // sin archivo: se usa el entorno
  }
}

/** Si falta una variable, la prueba FALLA (nunca se salta). */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name}: las pruebas de base de datos necesitan funtec_test (ver backend/.env.example)`);
  return value;
}

/** Conexión del usuario de la API (funtec_app) a funtec_test. */
export const appPool = () => new pg.Pool({ connectionString: required('TEST_DATABASE_URL'), max: 4 });
/** Conexión de administración (funtec_admin) a funtec_test: prepara datos y vacía tablas. */
export const adminPool = () => new pg.Pool({ connectionString: required('TEST_ADMIN_DATABASE_URL'), max: 2 });
export const appPrisma = (): PrismaClient => createPrismaClient(required('TEST_DATABASE_URL'));

export async function resetDatabase(admin: pg.Pool): Promise<void> {
  await admin.query('TRUNCATE TABLE "Lead", "GalleryItem", "ProductImage", "Product", "Service", "Category" CASCADE');
}

/** INSERT genérico; los nombres de tabla y columna vienen del código de la prueba, nunca de datos externos. */
export async function insertRow(db: pg.Pool, table: string, values: Record<string, unknown>): Promise<string> {
  const columns = Object.keys(values);
  const sql = `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns
    .map((_, i) => `$${i + 1}`)
    .join(', ')}) RETURNING id`;
  const result = await db.query<{ id: string }>(sql, Object.values(values));
  const id = result.rows[0]?.id;
  if (!id) throw new Error(`No se insertó la fila de ${table}`);
  return id;
}

export const insertCategory = (db: pg.Pool, overrides: Record<string, unknown> = {}) =>
  insertRow(db, 'Category', {
    id: randomUUID(),
    slug: `categoria-${randomUUID().slice(0, 8)}`,
    name: 'Categoría de prueba',
    updatedAt: new Date(),
    ...overrides,
  });

export const insertProduct = (db: pg.Pool, categoryId: string, overrides: Record<string, unknown> = {}) =>
  insertRow(db, 'Product', {
    id: randomUUID(),
    slug: `producto-${randomUUID().slice(0, 8)}`,
    name: 'Producto de prueba',
    seoTitle: 'Título de prueba',
    metaDescription: 'Descripción de prueba',
    summary: 'Resumen de prueba',
    description: 'Descripción de prueba',
    categoryId,
    materials: ['STAINLESS_STEEL'],
    updatedAt: new Date(),
    ...overrides,
  });

export const insertLead = (db: pg.Pool, overrides: Record<string, unknown> = {}) =>
  insertRow(db, 'Lead', {
    id: randomUUID(),
    name: 'Cliente de prueba',
    phone: '+573001234567',
    message: 'Mensaje de prueba',
    consentAt: new Date(),
    policyVersion: 'prueba-1',
    dedupeHash: 'a'.repeat(64),
    updatedAt: new Date(),
    ...overrides,
  });
