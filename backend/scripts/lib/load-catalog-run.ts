import path from 'node:path';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import { AdminEnvError, isLocalDatabase, loadCloudinaryConfig, requireAdminDatabaseUrl } from './admin-env.js';
import { applyCatalog } from './catalog-apply.js';
import { loadCatalog } from './catalog-load.js';
import { buildPlan, readDbState, type Plan, type PlanEntry } from './catalog-plan.js';
import { createCloudinaryStore, type ImageStore } from './cloudinary.js';
import { confirmWrite, type Ask } from './confirm.js';
import { assertOutsideRepo, defaultManifestPath, readManifest, writeManifest } from './manifest.js';

export type LoadCatalogDeps = {
  env: NodeJS.ProcessEnv;
  ask: Ask;
  out: (line: string) => void;
  /** Carpeta del repositorio: el manifiesto nunca puede quedar dentro. */
  repoRoot: string;
  /** Solo para pruebas. */
  prisma?: PrismaClient;
  store?: ImageStore;
};

type Options = { dryRun: boolean; cleanup: boolean; cleanupUnused: boolean; dir: string; imagesDir: string | undefined };

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv): Options | string {
  const options: Options = {
    dryRun: false,
    cleanup: false,
    cleanupUnused: false,
    dir: 'data/catalog',
    imagesDir: env['CATALOG_IMAGES_DIR'],
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--cleanup') options.cleanup = true;
    else if (arg === '--cleanup-unused') options.cleanupUnused = true;
    else if (arg === '--dir' || arg === '--images-dir') {
      const value = argv[++i];
      if (!value) return `Falta el valor de ${arg}.`;
      if (arg === '--dir') options.dir = value;
      else options.imagesDir = value;
    } else return `Opción desconocida: ${arg}`;
  }
  if ((options.cleanup || options.cleanupUnused) && options.dryRun) return '--dry-run no se combina con --cleanup ni --cleanup-unused.';
  return options;
}

const ACTION_LABEL = { create: 'CREAR', update: 'CAMBIAR', unchanged: '' } as const;

function printEntries(out: (line: string) => void, title: string, entries: PlanEntry[]): void {
  const changed = entries.filter((entry) => entry.action !== 'unchanged');
  out(`${title}: ${entries.length} en el archivo, ${changed.length} con cambios`);
  for (const entry of changed) {
    out(`  ${ACTION_LABEL[entry.action]} ${entry.key}${entry.fields.length ? `  (${entry.fields.join(', ')})` : ''}`);
  }
}

export function printPlan(out: (line: string) => void, plan: Plan): void {
  printEntries(out, 'Categorías', plan.categories);
  printEntries(out, 'Servicios', plan.services);
  printEntries(out, 'Productos', plan.products);
  printEntries(out, 'Galería', plan.gallery);
  out(`Imágenes por subir a Cloudinary: ${plan.uploads.length}`);
  for (const image of plan.uploads) out(`  ${image.publicId}  (${image.width}x${image.height}, ${(image.bytes / 1024).toFixed(0)} KB)`);
  if (plan.unused.length > 0) {
    out(`Imágenes que la base dejará de usar: ${plan.unused.length} (no se borran ahora; se anotan en el manifiesto)`);
    for (const publicId of plan.unused) out(`  ${publicId}`);
  }
}

async function cleanup(deps: LoadCatalogDeps, kind: 'rollback' | 'unused', prisma: PrismaClient | undefined): Promise<number> {
  const { out } = deps;
  const manifestPath = defaultManifestPath(deps.env);
  assertOutsideRepo(manifestPath, deps.repoRoot);
  const all = await readManifest(manifestPath);
  let pending = all.filter((entry) => entry.reason === kind).map((entry) => entry.publicId);
  if (pending.length === 0) {
    out(`No hay imágenes pendientes de tipo "${kind}" en ${manifestPath}.`);
    return 0;
  }

  if (kind === 'unused') {
    // Nunca se borra algo que la base vuelva a usar.
    const state = await readDbState(prisma!);
    const inUse = new Set([...state.products.flatMap((p) => p.images.map((i) => i.publicId)), ...state.gallery.map((g) => g.publicId)]);
    const stillUsed = pending.filter((publicId) => inUse.has(publicId));
    for (const publicId of stillUsed) out(`  se omite (la base la usa de nuevo): ${publicId}`);
    pending = pending.filter((publicId) => !inUse.has(publicId));
    await writeManifest(manifestPath, all.filter((entry) => !(entry.reason === 'unused' && stillUsed.includes(entry.publicId))));
    if (pending.length === 0) return 0;
  }

  out(`Se borrarán de Cloudinary ${pending.length} imagen(es):`);
  for (const publicId of pending) out(`  ${publicId}`);
  const message =
    kind === 'unused'
      ? 'Hazlo solo DESPUÉS de desplegar el frontend nuevo: la web publicada todavía puede mostrarlas.'
      : 'Son imágenes subidas por una corrida que falló.';
  const answer = (await deps.ask(`${message}\n¿Borrarlas? (s/N): `)).trim().toLowerCase();
  if (answer !== 's' && answer !== 'si' && answer !== 'sí') {
    out('No se borró nada.');
    return 0;
  }

  const store = deps.store ?? createCloudinaryStore(loadCloudinaryConfig(deps.env));
  const done = new Set<string>();
  for (const publicId of pending) {
    try {
      await store.destroy(publicId);
      done.add(publicId);
      out(`  borrada: ${publicId}`);
    } catch (error) {
      out(`  NO se pudo borrar ${publicId}: ${error instanceof Error ? error.message : 'error'}`);
    }
  }
  const latest = await readManifest(manifestPath);
  await writeManifest(manifestPath, latest.filter((entry) => !(entry.reason === kind && done.has(entry.publicId))));
  return done.size === pending.length ? 0 : 1;
}

/** Punto de entrada de scripts/load-catalog.ts. Devuelve el código de salida. */
export async function runLoadCatalog(argv: string[], deps: LoadCatalogDeps): Promise<number> {
  const { out } = deps;
  const options = parseArgs(argv, deps.env);
  if (typeof options === 'string') {
    out(options);
    out('Uso: npm run catalog:load -- [--dry-run] [--dir <carpeta>] [--images-dir <carpeta>] [--cleanup | --cleanup-unused]');
    return 2;
  }

  let ownPrisma: PrismaClient | undefined;
  try {
    const url = deps.prisma ? undefined : requireAdminDatabaseUrl(deps.env);
    const prisma = deps.prisma ?? (ownPrisma = createPrismaClient(url!));
    // Con una base inyectada (pruebas) se usa la URL del entorno, si hay, para decidir si es local.
    const checkedUrl = url ?? deps.env['ADMIN_DATABASE_URL'];
    const isLocal = checkedUrl ? isLocalDatabase(checkedUrl) : true;

    if (options.cleanup || options.cleanupUnused) {
      return await cleanup(deps, options.cleanup ? 'rollback' : 'unused', prisma);
    }

    if (!options.imagesDir) {
      out('Falta la carpeta de las fotos: define CATALOG_IMAGES_DIR en backend/.env.admin o usa --images-dir.');
      return 2;
    }
    const dir = path.resolve(options.dir);
    const result = await loadCatalog({ dir, imagesDir: options.imagesDir });
    if (!result.ok) {
      out(`El catálogo tiene ${result.errors.length} problema(s). NO se cambió nada:`);
      for (const error of result.errors) out(`  - ${error}`);
      return 1;
    }

    const plan = buildPlan(result.catalog, await readDbState(prisma));
    out(`Catálogo leído de ${dir}. Base de datos: ${isLocal ? 'LOCAL' : 'NO LOCAL (producción)'}.`);
    printPlan(out, plan);

    if (plan.missing.length > 0) {
      out('');
      out('Hay elementos en la base que NO están en el archivo. Faltar nunca archiva; el script se detiene hasta que lo resuelvas:');
      for (const item of plan.missing) out(`  - ${item.kind}: ${item.key}`);
      out('Agrégalos al archivo (con "status": "ARCHIVED" si ya no deben verse) y corre de nuevo. Nada se cambió.');
      return 1;
    }
    if (options.dryRun) {
      out('--dry-run: no se cambió nada.');
      return 0;
    }
    if (!plan.hasChanges) {
      out('Nada que cambiar.');
      return 0;
    }

    const manifestPath = defaultManifestPath(deps.env);
    assertOutsideRepo(manifestPath, deps.repoRoot);
    const store = plan.uploads.length > 0 ? (deps.store ?? createCloudinaryStore(loadCloudinaryConfig(deps.env))) : null;

    if (!(await confirmWrite(deps.ask, isLocal, 'Se aplicarán los cambios de arriba.'))) {
      out('Cancelado. No se cambió nada.');
      return 1;
    }

    const applied = await applyCatalog({ prisma, catalog: result.catalog, plan, store, manifestPath, log: out });
    out(`Listo. Imágenes subidas: ${applied.uploaded.length}.`);
    if (applied.unused.length > 0) {
      out(`${applied.unused.length} imagen(es) dejaron de usarse: bórralas DESPUÉS de desplegar el frontend con "npm run catalog:load -- --cleanup-unused".`);
    }
    if (!isLocal) out('Recuerda recompilar y desplegar el frontend para que el prerender incluya el catálogo nuevo.');
    return 0;
  } catch (error) {
    out(error instanceof AdminEnvError ? error.message : `Error: ${error instanceof Error ? error.message : 'desconocido'}`);
    return 1;
  } finally {
    await ownPrisma?.$disconnect();
  }
}

