import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { adminPool, appPool, appPrisma, insertLead, resetDatabase } from './helpers.js';

const ROLE = 'funtec_app';

// ── Lista esperada de permisos (postgresql-prisma, "Roles y permisos") ──────────────────────
const CATALOG_TABLES = ['Category', 'Product', 'ProductImage', 'Service', 'GalleryItem'];

const LEAD_SELECT = [
  'id', 'name', 'phone', 'email', 'vehicleBrand', 'vehicleModel', 'productId', 'serviceId', 'message',
  'marketingConsent', 'dedupeHash', 'notificationStatus', 'notificationAttempts', 'notificationNextAt',
  'notificationLockedUntil', 'notificationLastError', 'notifiedAt', 'createdAt', 'updatedAt',
];
const LEAD_INSERT = [
  'id', 'name', 'phone', 'email', 'vehicleBrand', 'vehicleModel', 'productId', 'serviceId', 'message',
  'consentAt', 'policyVersion', 'marketingConsent', 'marketingConsentAt', 'marketingPolicyVersion',
  'dedupeHash', 'notificationNextAt', 'createdAt', 'updatedAt',
  // Prisma envía siempre las columnas con valor por defecto (migración lead_insert_default_columns).
  'status', 'notificationStatus', 'notificationAttempts',
];
const LEAD_UPDATE = [
  'notificationStatus', 'notificationAttempts', 'notificationNextAt', 'notificationLockedUntil',
  'notificationLastError', 'notifiedAt', 'updatedAt',
];

describe('permisos del usuario de la API (funtec_app)', () => {
  let app: pg.Pool;
  let admin: pg.Pool;
  let prisma: PrismaClient;

  beforeAll(() => {
    app = appPool();
    admin = adminPool();
    prisma = appPrisma();
  });
  afterAll(async () => {
    await prisma.$disconnect();
    await app.end();
    await admin.end();
  });
  beforeEach(() => resetDatabase(admin));

  describe('lo que SÍ puede hacer', () => {
    it.each(CATALOG_TABLES)('lee %s', async (table) => {
      await expect(app.query(`SELECT count(*) FROM "${table}"`)).resolves.toBeDefined();
    });

    it('inserta un lead con Prisma', async () => {
      const lead = await prisma.lead.create({
        data: {
          name: 'Cliente de prueba',
          phone: '+573001234567',
          message: 'Mensaje de prueba',
          consentAt: new Date(),
          policyVersion: 'prueba-1',
          dedupeHash: 'b'.repeat(64),
        },
        select: { id: true },
      });
      expect(lead.id).toBeTruthy();
    });

    it('actualiza la notificación con Prisma, incluido updatedAt', async () => {
      const id = await insertLead(admin);
      const before = await admin.query<{ updatedAt: Date }>('SELECT "updatedAt" FROM "Lead" WHERE id = $1', [id]);
      await new Promise((resolve) => setTimeout(resolve, 20));

      await prisma.lead.update({
        where: { id },
        data: { notificationStatus: 'SENT', notificationAttempts: 1, notifiedAt: new Date() },
        select: { id: true },
      });

      const after = await admin.query<{ notificationStatus: string; updatedAt: Date }>(
        'SELECT "notificationStatus", "updatedAt" FROM "Lead" WHERE id = $1',
        [id],
      );
      expect(after.rows[0]?.notificationStatus).toBe('SENT');
      expect(after.rows[0]?.updatedAt.getTime()).toBeGreaterThan(before.rows[0]?.updatedAt.getTime() ?? Infinity);
    });
  });

  describe('lo que NO puede hacer ("permission denied")', () => {
    const forbidden: [string, string][] = [
      ['cambiar el estado de un lead', `UPDATE "Lead" SET "status" = 'CONTACTED'`],
      ['marcar contactado', `UPDATE "Lead" SET "contactedAt" = now()`],
      ['cambiar el consentimiento comercial', `UPDATE "Lead" SET "marketingConsent" = true`],
      ['registrar un retiro del consentimiento', `UPDATE "Lead" SET "marketingConsentWithdrawnAt" = now()`],
      ['cambiar la autorización', `UPDATE "Lead" SET "consentAt" = now()`],
      ['editar el mensaje de un lead', `UPDATE "Lead" SET "message" = 'x'`],
      ['borrar leads', `DELETE FROM "Lead"`],
      ['vaciar leads', `TRUNCATE "Lead"`],
      ['leer la autorización de un lead', `SELECT "consentAt" FROM "Lead"`],
      ['leer el estado de un lead', `SELECT "status" FROM "Lead"`],
      ['insertar en el catálogo', `INSERT INTO "Category" ("id", "slug", "name", "updatedAt") VALUES ('x', 'x', 'x', now())`],
      ['editar el catálogo', `UPDATE "Product" SET "name" = 'x'`],
      ['borrar del catálogo', `DELETE FROM "Product"`],
      ['leer la tabla de migraciones', `SELECT * FROM "_prisma_migrations"`],
      ['crear tablas', `CREATE TABLE intruso (id int)`],
    ];

    it.each(forbidden)('no puede %s', async (_name, sql) => {
      await expect(app.query(sql)).rejects.toThrow(/permission denied/i);
    });
  });

  describe('permisos exactos', () => {
    it('el rol no es superusuario ni puede crear bases o roles', async () => {
      const { rows } = await admin.query(
        'SELECT rolsuper, rolcreatedb, rolcreaterole, rolinherit FROM pg_roles WHERE rolname = $1',
        [ROLE],
      );
      expect(rows[0]).toMatchObject({ rolsuper: false, rolcreatedb: false, rolcreaterole: false });
    });

    it('no crea objetos en el esquema ni en la base', async () => {
      const { rows } = await admin.query(
        `SELECT has_schema_privilege($1, 'public', 'USAGE') AS usage,
                has_schema_privilege($1, 'public', 'CREATE') AS create_schema,
                has_database_privilege($1, current_database(), 'CREATE') AS create_db`,
        [ROLE],
      );
      expect(rows[0]).toEqual({ usage: true, create_schema: false, create_db: false });
    });

    it('los permisos reales coinciden exactamente con la lista esperada', async () => {
      const columns = await admin.query<{ table_name: string; column_name: string }>(
        `SELECT c.table_name, c.column_name
           FROM information_schema.columns c
           JOIN information_schema.tables t USING (table_schema, table_name)
          WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
          ORDER BY 1, 2`,
      );

      // Una tabla nueva obliga a actualizar esta prueba: no puede quedar sin revisar.
      const tables = [...new Set(columns.rows.map((r) => r.table_name))].sort();
      expect(tables).toEqual([...CATALOG_TABLES, 'Lead', '_prisma_migrations'].sort());

      const expected = new Map<string, string[]>();
      for (const { table_name: table, column_name: column } of columns.rows) {
        const privileges: string[] = [];
        if (CATALOG_TABLES.includes(table)) privileges.push('SELECT');
        if (table === 'Lead') {
          if (LEAD_SELECT.includes(column)) privileges.push('SELECT');
          if (LEAD_INSERT.includes(column)) privileges.push('INSERT');
          if (LEAD_UPDATE.includes(column)) privileges.push('UPDATE');
        }
        expected.set(`${table}.${column}`, privileges.sort());
      }

      const actual = new Map<string, string[]>();
      for (const { table_name: table, column_name: column } of columns.rows) {
        const { rows } = await admin.query<{ privilege: string }>(
          `SELECT p AS privilege FROM unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) AS p
            WHERE has_column_privilege($1, format('%I.%I', 'public', $2::text), $3, p)`,
          [ROLE, table, column],
        );
        actual.set(`${table}.${column}`, rows.map((r) => r.privilege).sort());
      }
      expect(Object.fromEntries(actual)).toEqual(Object.fromEntries(expected));

      // Privilegios de tabla completa que la API nunca debe tener.
      for (const table of tables) {
        const { rows } = await admin.query<{ privilege: string }>(
          `SELECT p AS privilege FROM unnest(ARRAY['DELETE','TRUNCATE','TRIGGER']) AS p
            WHERE has_table_privilege($1, format('%I.%I', 'public', $2::text), p)`,
          [ROLE, table],
        );
        expect(rows, `privilegios de tabla sobre ${table}`).toEqual([]);
      }
    });
  });
});
