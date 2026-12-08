import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Manifiesto local de imágenes de Cloudinary pendientes de borrar. Vive FUERA del repositorio
 * (por defecto en la carpeta personal del usuario): un archivo así nunca debe llegar a git.
 *   - "rollback": subidas en una corrida cuya escritura en la base falló y que no se pudieron borrar.
 *   - "unused": ya no las usa ninguna fila; se borran DESPUÉS de desplegar el frontend nuevo.
 */
export type ManifestEntry = { publicId: string; reason: 'rollback' | 'unused'; at: string };

export function defaultManifestPath(env: NodeJS.ProcessEnv = process.env): string {
  const dir = env['CATALOG_STATE_DIR'] ?? path.join(os.homedir(), '.funtec-web');
  return path.join(dir, 'cloudinary-pendientes.json');
}

/** Falla si el manifiesto quedaría dentro del repositorio (public) o de cualquier carpeta que se suba. */
export function assertOutsideRepo(manifestPath: string, repoRoot: string): void {
  const relative = path.relative(path.resolve(repoRoot), path.resolve(manifestPath));
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    throw new Error('El manifiesto de Cloudinary no puede estar dentro del repositorio: define CATALOG_STATE_DIR fuera de él.');
  }
}

export async function readManifest(manifestPath: string): Promise<ManifestEntry[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as ManifestEntry[]) : [];
  } catch {
    return [];
  }
}

export async function writeManifest(manifestPath: string, entries: ManifestEntry[]): Promise<void> {
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
}

/** Agrega entradas sin repetir (mismo public_id y motivo). */
export async function addToManifest(manifestPath: string, publicIds: string[], reason: ManifestEntry['reason']): Promise<void> {
  if (publicIds.length === 0) return;
  const current = await readManifest(manifestPath);
  const at = new Date().toISOString();
  for (const publicId of publicIds) {
    if (!current.some((entry) => entry.publicId === publicId && entry.reason === reason)) current.push({ publicId, reason, at });
  }
  await writeManifest(manifestPath, current);
}
