import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadCloudinaryConfig, AdminEnvError, isLocalDatabase, requireAdminDatabaseUrl } from '../../scripts/lib/admin-env.js';
import { CloudinaryError, createCloudinaryStore, signParameters } from '../../scripts/lib/cloudinary.js';
import { startFakeBrevo, type FakeBrevo } from '../worker/fake-brevo.js';
import { EXAMPLE_IMAGES } from './helpers.js';
import path from 'node:path';

const config = { cloudName: 'demo-nube', apiKey: '123456789', apiSecret: 'secreto-ficticio' };
const file = path.join(EXAMPLE_IMAGES, 'ejemplo-1.png');

describe('signParameters (ejemplos de la documentación oficial de Cloudinary)', () => {
  it('solo con timestamp', () => {
    expect(signParameters({ timestamp: '1315060510' }, 'abcd')).toBe('a21ad0f63beb4de2e5575204b79ab90bffb02c10');
  });

  it('con public_id y eager: ordena alfabéticamente y deja fuera file, api_key, cloud_name y resource_type', () => {
    const params = {
      timestamp: '1315060510',
      public_id: 'sample_image',
      eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
      file: 'sample.jpg',
      api_key: '1234',
      cloud_name: 'demo',
      resource_type: 'image',
    };
    expect(signParameters(params, 'abcd')).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
});

describe('almacén de Cloudinary (contra un servidor falso local)', () => {
  let fake: FakeBrevo;
  let baseUrl: string;
  beforeAll(async () => {
    fake = await startFakeBrevo();
    baseUrl = new URL(fake.endpoint).origin;
  });
  afterAll(() => fake.close());
  beforeEach(() => {
    fake.requests.length = 0;
  });

  const store = (timeoutMs?: number) => createCloudinaryStore(config, { baseUrl, ...(timeoutMs ? { timeoutMs } : {}) });

  it('sube con firma válida, overwrite=false y el public_id pedido', async () => {
    fake.reply = () => ({ status: 200, body: { public_id: 'funtec/producto-uno/abc', width: 1200, height: 900, existing: false } });
    const size = await store().upload({ publicId: 'funtec/producto-uno/abc', absPath: file });

    expect(size).toEqual({ width: 1200, height: 900 });
    const request = fake.requests[0]!;
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/v1_1/demo-nube/image/upload');
    const field = (name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)\\r\\n`).exec(request.body)?.[1];
    expect(field('public_id')).toBe('funtec/producto-uno/abc');
    expect(field('overwrite')).toBe('false');
    expect(field('api_key')).toBe('123456789');
    expect(request.body).toContain('name="file"');
    // La firma coincide con la que daría Cloudinary para esos parámetros.
    const timestamp = field('timestamp')!;
    expect(field('signature')).toBe(signParameters({ public_id: 'funtec/producto-uno/abc', overwrite: 'false', timestamp }, 'secreto-ficticio'));
    // El secreto nunca viaja.
    expect(request.body).not.toContain('secreto-ficticio');
  });

  it('un error HTTP se reporta con el mensaje de Cloudinary y sin el secreto', async () => {
    fake.reply = () => ({ status: 401, body: { error: { message: 'Invalid Signature abc' } } });
    const error = await store()
      .upload({ publicId: 'x/y', absPath: file })
      .then(() => undefined, (e: unknown) => e as CloudinaryError);
    expect(error).toBeInstanceOf(CloudinaryError);
    expect(error?.message).toBe('upload x/y: HTTP 401 — Invalid Signature abc');
    expect(error?.message).not.toContain('secreto-ficticio');
  });

  it('una respuesta con otro public_id o sin medidas se rechaza', async () => {
    fake.reply = () => ({ status: 200, body: { public_id: 'otro', width: 10, height: 10 } });
    await expect(store().upload({ publicId: 'x/y', absPath: file })).rejects.toThrow(/respuesta inesperada/);
    fake.reply = () => ({ status: 200, body: { public_id: 'x/y' } });
    await expect(store().upload({ publicId: 'x/y', absPath: file })).rejects.toThrow(/respuesta inesperada/);
  });

  it('sin respuesta de la red o con el tiempo agotado falla sin detalles de red', async () => {
    fake.reply = () => ({ status: 200, delayMs: 1500 });
    await expect(store(200).upload({ publicId: 'x/y', absPath: file })).rejects.toThrow('upload: sin respuesta de Cloudinary');
    fake.reply = () => ({ status: 200, destroy: true });
    await expect(store().destroy('x/y')).rejects.toThrow('destroy: sin respuesta de Cloudinary');
  });

  it('borrar: "ok" y "not found" cuentan como borrada; un 404 también', async () => {
    fake.reply = () => ({ status: 200, body: { result: 'ok' } });
    await expect(store().destroy('x/y')).resolves.toBeUndefined();
    expect(fake.requests[0]!.url).toBe('/v1_1/demo-nube/image/destroy');
    fake.reply = () => ({ status: 200, body: { result: 'not found' } });
    await expect(store().destroy('x/y')).resolves.toBeUndefined();
    fake.reply = () => ({ status: 404, body: { error: { message: 'Resource not found - x/y' } } });
    await expect(store().destroy('x/y')).resolves.toBeUndefined();
  });

  it('borrar: otro error o una respuesta rara fallan', async () => {
    fake.reply = () => ({ status: 403, body: { error: { message: 'Not allowed' } } });
    await expect(store().destroy('x/y')).rejects.toThrow('HTTP 403');
    fake.reply = () => ({ status: 200, body: { result: 'quién sabe' } });
    await expect(store().destroy('x/y')).rejects.toThrow(/respuesta inesperada/);
  });

  it('no sigue redirecciones (la firma y la clave no viajan a otro lugar)', async () => {
    const elsewhere = await startFakeBrevo();
    try {
      fake.reply = () => ({ status: 302, location: elsewhere.endpoint });
      await expect(store().destroy('x/y')).rejects.toThrow(CloudinaryError);
      expect(elsewhere.requests).toHaveLength(0);
    } finally {
      await elsewhere.close();
    }
  });
});

describe('admin-env', () => {
  it('reconoce una base local y trata todo lo demás como producción', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) expect(isLocalDatabase(`postgresql://u:p@${host}:5432/db`)).toBe(true);
    for (const host of ['db.ejemplo.com', '10.0.0.5', 'localhost.ejemplo.com']) expect(isLocalDatabase(`postgresql://u:p@${host}:5432/db`)).toBe(false);
  });

  it('ADMIN_DATABASE_URL falta o no es PostgreSQL: el mensaje nombra la variable y nunca su valor', () => {
    expect(() => requireAdminDatabaseUrl({})).toThrow(AdminEnvError);
    const bad = { ADMIN_DATABASE_URL: 'mysql://usuario:clave-secreta@host/db' };
    expect(() => requireAdminDatabaseUrl(bad)).toThrow('ADMIN_DATABASE_URL no es una URL de PostgreSQL');
    try {
      requireAdminDatabaseUrl(bad);
    } catch (error) {
      expect((error as Error).message).not.toContain('clave-secreta');
    }
  });

  it('las credenciales de Cloudinary son obligatorias y se validan', () => {
    expect(() => loadCloudinaryConfig({})).toThrow(/CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET/);
    expect(() => loadCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: 'a/b', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' })).toThrow(/CLOUD_NAME/);
    expect(loadCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: 'nube', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' })).toEqual({
      cloudName: 'nube', apiKey: 'k', apiSecret: 's',
    });
  });
});
