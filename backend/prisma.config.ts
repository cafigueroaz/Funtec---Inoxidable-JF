import { defineConfig } from 'prisma/config';

// Conexión de ADMINISTRACIÓN (dueño del esquema): migraciones y seed, solo desde el PC del
// propietario. La API usa DATABASE_URL (funtec_app) y nunca esta conexión.
// Node 24 carga el archivo sin dotenv; si no existe (por ejemplo en CI), las variables
// ya vienen del entorno.
try {
  process.loadEnvFile('.env.admin');
} catch {
  // sin archivo local: se usa el entorno
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env['ADMIN_DATABASE_URL'] ?? '',
  },
});
