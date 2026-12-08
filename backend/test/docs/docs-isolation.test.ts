// Aislamiento estático de la documentación: complementa la prueba que arranca el servidor.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

function listTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : listTs(full);
    return entry.name.endsWith('.ts') ? [full] : [];
  });
}

const files = listTs(SRC).map((full) => ({
  path: relative(SRC, full).split('\\').join('/'),
  text: readFileSync(full, 'utf8'),
}));
const outsideDocs = files.filter((file) => !file.path.startsWith('docs/'));

const DOCS_LIBS = /swagger-ui-express|zod-to-openapi/;
// `import ... from 'x'`, `import 'x'`, `export ... from 'x'` y `require('x')`: todo lo que no es import() dinámico.
const staticImportOf = (target: string) =>
  new RegExp(`(?:^|\\n)\\s*(?:import|export)\\b[^;\\n]*?['"][^'"]*${target}[^'"]*['"]|require\\(\\s*['"][^'"]*${target}`);

describe('aislamiento de la documentación', () => {
  it('hay archivos de documentación y archivos fuera de ella (la prueba no está vacía)', () => {
    expect(files.some((file) => file.path.startsWith('docs/'))).toBe(true);
    expect(outsideDocs.length).toBeGreaterThan(10);
  });

  it('ningún archivo fuera de src/docs/ nombra las librerías de la documentación', () => {
    for (const file of outsideDocs) expect(file.text, file.path).not.toMatch(DOCS_LIBS);
  });

  it('ningún archivo fuera de src/docs/ importa src/docs de forma estática', () => {
    for (const file of outsideDocs) expect(file.text, file.path).not.toMatch(staticImportOf('docs/'));
  });

  it('el único import de src/docs es el import() dinámico de server.ts, condicionado a desarrollo', () => {
    const references = outsideDocs.filter((file) => /docs\/index\.js/.test(file.text));
    expect(references.map((file) => file.path)).toStrictEqual(['server.ts']);
    const server = references[0]?.text ?? '';
    expect(server).toMatch(/await import\(\s*'\.\/docs\/index\.js'\s*\)/);
    expect(server).toMatch(/if \(config\.swaggerEnabled && config\.nodeEnv !== 'production'\)/);
    // El import dinámico está después de esa condición.
    const condition = server.indexOf("config.nodeEnv !== 'production'");
    const dynamicImport = server.indexOf("import('./docs/index.js')");
    expect(condition).toBeGreaterThan(-1);
    expect(dynamicImport).toBeGreaterThan(condition);
  });

  it('app.ts no importa nada de la documentación: solo recibe un manejador y se niega en producción', () => {
    const app = files.find((file) => file.path === 'app.ts');
    expect(app?.text).not.toMatch(/from '\.\/docs/);
    expect(app?.text).toMatch(/config\.nodeEnv === 'production'/);
  });

  it('el detector de imports estáticos funciona (control)', () => {
    expect("import x from './docs/index.js';").toMatch(staticImportOf('docs/'));
    expect("import './docs/index.js';").toMatch(staticImportOf('docs/'));
    expect("export { y } from './docs/index.js';").toMatch(staticImportOf('docs/'));
    expect("const { y } = await import('./docs/index.js');").not.toMatch(staticImportOf('docs/'));
  });
});
