import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { CloudinaryConfig } from './admin-env.js';

/**
 * Cloudinary por su API REST con fetch, sin SDK (misma decisión que Brevo: sin dependencias nuevas).
 * Documentación revisada el 8 de diciembre de 2026:
 *   https://cloudinary.com/documentation/image_upload_api_reference_upload
 *   https://cloudinary.com/documentation/authentication_signatures
 * - Firma: se ordenan alfabéticamente los parámetros "nombre=valor" (sin file, cloud_name,
 *   resource_type ni api_key), se unen con "&", se agrega el secreto sin separador y se aplica SHA-1.
 * - `overwrite=false`: si el public_id ya existe no se sobrescribe.
 * Lo que la documentación NO aclara (y por eso no se usa): el campo `existing` de la respuesta y el
 * cuerpo de "no encontrado" al borrar. El script no depende de ellos.
 */

/** Lo que el script necesita de un almacén de imágenes. En las pruebas se reemplaza por uno en memoria. */
export type ImageStore = {
  upload(image: { publicId: string; absPath: string }): Promise<{ width: number; height: number }>;
  /** Borra una imagen; que ya no exista cuenta como borrada. */
  destroy(publicId: string): Promise<void>;
};

export class CloudinaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudinaryError';
  }
}

/** Firma de la API de Cloudinary (SHA-1, el valor por defecto documentado). */
export function signParameters(params: Record<string, string>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .filter((key) => !['file', 'cloud_name', 'resource_type', 'api_key', 'signature'].includes(key))
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(toSign + apiSecret).digest('hex');
}

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

async function readBody(response: Response): Promise<{ json: Record<string, unknown> | undefined; message: string }> {
  const text = await response.text().catch(() => '');
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    const error = json['error'] as { message?: unknown } | undefined;
    return { json, message: typeof error?.message === 'string' ? error.message : '' };
  } catch {
    return { json: undefined, message: '' };
  }
}

export function createCloudinaryStore(config: CloudinaryConfig, options: { baseUrl?: string; timeoutMs?: number } = {}): ImageStore {
  const base = `${options.baseUrl ?? 'https://api.cloudinary.com'}/v1_1/${config.cloudName}/image`;
  const timeout = options.timeoutMs ?? 60_000;

  async function post(action: 'upload' | 'destroy', params: Record<string, string>, file?: Blob) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signed = { ...params, timestamp };
    const form = new FormData();
    for (const [key, value] of Object.entries(signed)) form.set(key, value);
    form.set('api_key', config.apiKey);
    form.set('signature', signParameters(signed, config.apiSecret));
    if (file) form.set('file', file, 'imagen');
    try {
      return await fetch(`${base}/${action}`, { method: 'POST', body: form, signal: AbortSignal.timeout(timeout), redirect: 'error' });
    } catch {
      throw new CloudinaryError(`${action}: sin respuesta de Cloudinary (red o tiempo agotado)`);
    }
  }

  return {
    async upload({ publicId, absPath }) {
      const extension = absPath.slice(absPath.lastIndexOf('.')).toLowerCase();
      const bytes = await readFile(absPath);
      const blob = new Blob([bytes], { type: MIME[extension] ?? 'application/octet-stream' });
      // overwrite=false: nunca se pisa una imagen existente. El public_id no lleva extensión.
      const response = await post('upload', { public_id: publicId, overwrite: 'false' }, blob);
      const { json, message } = await readBody(response);
      if (!response.ok) throw new CloudinaryError(`upload ${publicId}: HTTP ${response.status}${message ? ` — ${message}` : ''}`);
      const width = json?.['width'];
      const height = json?.['height'];
      if (json?.['public_id'] !== publicId || typeof width !== 'number' || typeof height !== 'number') {
        throw new CloudinaryError(`upload ${publicId}: respuesta inesperada de Cloudinary`);
      }
      return { width, height };
    },

    async destroy(publicId) {
      const response = await post('destroy', { public_id: publicId });
      const { json, message } = await readBody(response);
      if (response.status === 404) return; // ya no existe
      if (!response.ok) throw new CloudinaryError(`destroy ${publicId}: HTTP ${response.status}${message ? ` — ${message}` : ''}`);
      const result = json?.['result'];
      if (result !== 'ok' && result !== 'not found') throw new CloudinaryError(`destroy ${publicId}: respuesta inesperada de Cloudinary`);
    },
  };
}
