import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

describe('package.json', () => {
  it('todas las dependencias tienen versión exacta (sin ^, ~ ni rangos)', () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [name, version] of Object.entries(all)) {
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('no incluye dependencias fuera de lo aprobado para esta fase', () => {
    const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const forbidden of ['jsonwebtoken', 'jose', 'bcryptjs', 'mongoose', 'dotenv', 'swagger-ui-express']) {
      expect(all).not.toContain(forbidden);
    }
  });
});
