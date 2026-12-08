import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Los scripts locales (catálogo y cotizaciones) usan la conexión de ADMINISTRACIÓN y credenciales de
// Cloudinary: nunca deben llegar al servidor. Esta prueba lo vigila por tres caminos.

function files(dir: string, extension: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : files(full, extension);
    return extension.test(name) ? [full] : [];
  });
}

describe('aislamiento de scripts/', () => {
  it('ningún archivo de src/ importa scripts/', () => {
    const offenders = files('src', /\.ts$/).filter((file) => /from\s+['"][^'"]*scripts\//.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('el build de producción solo compila src/ (los scripts quedan fuera de dist/)', () => {
    const build = JSON.parse(readFileSync('tsconfig.build.json', 'utf8')) as { include: string[] };
    expect(build.include).toEqual(['src']);
  });

  it('la conexión de administración y las credenciales de Cloudinary no aparecen en src/', () => {
    const offenders = files('src', /\.ts$/).filter((file) => /ADMIN_DATABASE_URL|CLOUDINARY_/.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('ni la API ni el worker leen variables de administración (sus configuraciones las ignoran)', async () => {
    const { loadConfig } = await import('../../src/config/env.js');
    const { loadWorkerConfig } = await import('../../src/config/worker-env.js');
    const admin = {
      ADMIN_DATABASE_URL: 'postgresql://funtec_admin:clave-ficticia@localhost:5432/funtec_dev',
      CLOUDINARY_API_SECRET: 'secreto-ficticio',
    };
    const api = loadConfig({
      CORS_ORIGINS: 'http://localhost:4200',
      DATABASE_URL: 'postgresql://funtec_app:clave-ficticia@localhost:5432/funtec_dev',
      PRIVACY_POLICY_VERSION: 'prueba-1',
      ...admin,
    });
    const worker = loadWorkerConfig({ DATABASE_URL: 'postgresql://funtec_app:clave-ficticia@localhost:5432/funtec_dev', ...admin });
    expect(JSON.stringify(api)).not.toMatch(/funtec_admin|secreto-ficticio/);
    expect(JSON.stringify(worker)).not.toMatch(/funtec_admin|secreto-ficticio/);
  });

  it('las carpetas de datos reales y el manifiesto no se suben a git', () => {
    const ignore = readFileSync(path.resolve('..', '.gitignore'), 'utf8');
    expect(ignore).toMatch(/^backend\/data\/catalog\/$/m);
    expect(ignore).not.toMatch(/catalog\.example/);
  });
});
