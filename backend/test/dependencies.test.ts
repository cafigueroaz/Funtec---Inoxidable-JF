import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

// Librerías de la documentación: existen solo en desarrollo.
const DOCS_PACKAGES = ['swagger-ui-express', '@asteasolutions/zod-to-openapi', '@types/swagger-ui-express'];

describe('package.json', () => {
  it('todas las dependencias tienen versión exacta (sin ^, ~ ni rangos)', () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [name, version] of Object.entries(all)) {
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('no incluye dependencias fuera de lo aprobado', () => {
    const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const forbidden of ['jsonwebtoken', 'jose', 'bcryptjs', 'mongoose', 'dotenv', 'swagger-jsdoc', 'nodemailer', '@getbrevo/brevo']) {
      expect(all).not.toContain(forbidden);
    }
  });

  it('las librerías de la documentación son solo de desarrollo (no están en dependencies)', () => {
    const production = Object.keys(pkg.dependencies);
    const development = Object.keys(pkg.devDependencies);
    for (const name of DOCS_PACKAGES) {
      expect(production, `${name} no puede estar en dependencies`).not.toContain(name);
      expect(development, `${name} debe estar en devDependencies`).toContain(name);
    }
  });
});
