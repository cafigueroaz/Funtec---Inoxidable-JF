import { defineConfig } from 'prisma/config';
import base from './prisma.config.js';

// Igual que prisma.config.ts, pero apunta a la base de pruebas (funtec_test).
// Uso: prisma migrate deploy --config prisma.test.config.ts   (npm run db:migrate:test)
export default defineConfig({
  ...base,
  datasource: {
    url: process.env['TEST_ADMIN_DATABASE_URL'] ?? '',
  },
});
