// Producción NUNCA carga la documentación. Estas pruebas arrancan el servidor real (src/server.ts)
// como proceso aparte, con un gancho que hace fallar cualquier intento de cargar swagger-ui-express
// o @asteasolutions/zod-to-openapi. Si producción las cargara, el servidor no arrancaría.
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const BACKEND = fileURLToPath(new URL('../../', import.meta.url));
const BLOCK = pathToFileURL(fileURLToPath(new URL('../fixtures/block-docs-register.mjs', import.meta.url))).href;

const children: ChildProcess[] = [];
afterEach(() => {
  for (const child of children.splice(0)) child.kill();
});

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

type Run = { port: number; output: () => string; exited: Promise<number | null> };

function startServer(env: Record<string, string>, port: number, blockDocs: boolean): Run {
  const args = ['--import', 'tsx', ...(blockDocs ? ['--import', BLOCK] : []), 'src/server.ts'];
  const child = spawn(process.execPath, args, {
    cwd: BACKEND,
    env: {
      ...process.env,
      PORT: String(port),
      CORS_ORIGINS: 'https://www.inoxidablejf.com',
      TRUST_PROXY: '0',
      LOG_LEVEL: 'info',
      // Valores ficticios: el servidor no consulta la base mientras nadie pida datos.
      DATABASE_URL: 'postgresql://funtec_app:clave-ficticia@127.0.0.1:1/funtec_test',
      PRIVACY_POLICY_VERSION: 'prueba-1',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  let out = '';
  child.stdout?.on('data', (chunk: Buffer) => (out += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (out += chunk.toString()));
  const exited = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
  return { port, output: () => out, exited };
}

/** Espera a que el servidor responda /health, o a que el proceso termine. */
async function waitUntilUp(run: Run): Promise<'up' | 'exited'> {
  let exited = false;
  void run.exited.then(() => (exited = true));
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    if (exited) return 'exited';
    try {
      const res = await fetch(`http://127.0.0.1:${run.port}/api/v1/health`);
      if (res.status === 200) return 'up';
    } catch {
      // todavía no escucha
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`El servidor no arrancó a tiempo. Salida:\n${run.output()}`);
}

const get = (run: Run, path: string) => fetch(`http://127.0.0.1:${run.port}${path}`, { redirect: 'manual' });

describe('la documentación en producción', () => {
  it('con las librerías de documentación bloqueadas, producción arranca y /api/v1/docs no existe', async () => {
    const run = startServer({ NODE_ENV: 'production' }, await freePort(), true);
    expect(await waitUntilUp(run)).toBe('up');
    expect((await get(run, '/api/v1/docs/')).status).toBe(404);
    expect((await get(run, '/api/v1/docs/openapi.json')).status).toBe(404);
    expect(run.output()).not.toContain('BLOQUEADO');
  }, 40_000);

  it('desarrollo sin SWAGGER_ENABLED tampoco las carga', async () => {
    const run = startServer({ NODE_ENV: 'development', SWAGGER_ENABLED: 'false' }, await freePort(), true);
    expect(await waitUntilUp(run)).toBe('up');
    expect((await get(run, '/api/v1/docs/')).status).toBe(404);
  }, 40_000);

  it('NODE_ENV=production con SWAGGER_ENABLED=true no arranca (la configuración lo impide)', async () => {
    const run = startServer({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }, await freePort(), true);
    expect(await waitUntilUp(run)).toBe('exited');
    expect(await run.exited).not.toBe(0);
    expect(run.output()).toContain('SWAGGER_ENABLED');
    expect(run.output()).not.toContain('BLOQUEADO');
  }, 40_000);

  // Control negativo: demuestra que el bloqueo funciona. Si el gancho no bloqueara nada, las
  // pruebas de arriba pasarían aunque producción cargara la documentación.
  it('control: en desarrollo con Swagger activo y el bloqueo puesto, el servidor NO arranca', async () => {
    const run = startServer({ NODE_ENV: 'development', SWAGGER_ENABLED: 'true' }, await freePort(), true);
    expect(await waitUntilUp(run)).toBe('exited');
    expect(await run.exited).not.toBe(0);
    expect(run.output()).toContain('BLOQUEADO');
  }, 40_000);

  it('control: en desarrollo con Swagger activo y sin bloqueo, la documentación sí se sirve', async () => {
    const run = startServer({ NODE_ENV: 'development', SWAGGER_ENABLED: 'true' }, await freePort(), false);
    expect(await waitUntilUp(run)).toBe('up');
    expect((await get(run, '/api/v1/docs/')).status).toBe(200);
    const spec = await get(run, '/api/v1/docs/openapi.json');
    expect(spec.status).toBe(200);
    expect(((await spec.json()) as { openapi: string }).openapi).toBe('3.1.0');
  }, 40_000);
});
