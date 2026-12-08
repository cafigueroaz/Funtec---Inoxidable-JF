import type { PrismaClient } from '../../src/lib/prisma.js';
import type { Catalog } from './catalog-load.js';
import type { Plan } from './catalog-plan.js';
import type { ImageStore } from './cloudinary.js';
import { addToManifest } from './manifest.js';

export type ApplyResult = { uploaded: string[]; unused: string[] };

export class ApplyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApplyError';
  }
}

/** Borra las imágenes subidas en esta corrida. Si alguna no se puede borrar, queda en el manifiesto. */
async function rollbackUploads(store: ImageStore, uploaded: string[], manifestPath: string, log: (line: string) => void): Promise<void> {
  const stuck: string[] = [];
  for (const publicId of uploaded) {
    try {
      await store.destroy(publicId);
    } catch {
      stuck.push(publicId);
    }
  }
  if (stuck.length > 0) {
    await addToManifest(manifestPath, stuck, 'rollback');
    log(`No se pudieron borrar ${stuck.length} imagen(es) de Cloudinary; quedaron en ${manifestPath}. Bórralas con: npm run catalog:load -- --cleanup`);
  } else if (uploaded.length > 0) {
    log(`Se borraron de Cloudinary las ${uploaded.length} imagen(es) subidas en esta corrida.`);
  }
}

/**
 * Aplica el plan: primero sube a Cloudinary lo nuevo, luego escribe TODO en PostgreSQL en una sola
 * transacción. Cloudinary y PostgreSQL no comparten transacción: si la base falla, se borran de
 * Cloudinary las imágenes que esta corrida subió.
 */
export async function applyCatalog(options: {
  prisma: PrismaClient;
  catalog: Catalog;
  plan: Plan;
  store: ImageStore | null;
  manifestPath: string;
  log: (line: string) => void;
}): Promise<ApplyResult> {
  const { prisma, catalog, plan, store, manifestPath, log } = options;
  if (plan.missing.length > 0) throw new ApplyError('Hay elementos en la base que no están en el archivo: no se aplica nada.');
  if (plan.uploads.length > 0 && !store) throw new ApplyError('Hay imágenes por subir y no hay credenciales de Cloudinary.');

  const uploaded: string[] = [];
  const attempted: string[] = [];
  try {
    for (const image of plan.uploads) {
      attempted.push(image.publicId);
      const size = await store!.upload({ publicId: image.publicId, absPath: image.absPath });
      uploaded.push(image.publicId);
      if (size.width !== image.width || size.height !== image.height) {
        throw new ApplyError(
          `Cloudinary midió ${image.publicId} como ${size.width}x${size.height} y el archivo mide ${image.width}x${image.height}. No se escribe nada.`,
        );
      }
      log(`  subida ${uploaded.length}/${plan.uploads.length}: ${image.publicId}`);
    }
  } catch (error) {
    // La imagen que falló a medio subir también se intenta borrar.
    await rollbackUploads(store!, attempted, manifestPath, log);
    throw error;
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        const categoryId = new Map<string, string>();
        for (const c of catalog.categories) {
          const data = { name: c.name, description: c.description ?? null, sortOrder: c.sortOrder, status: c.status };
          const row = await tx.category.upsert({ where: { slug: c.slug }, create: { slug: c.slug, ...data }, update: data, select: { id: true } });
          categoryId.set(c.slug, row.id);
        }

        for (const s of catalog.services) {
          const data = {
            name: s.name, seoTitle: s.seoTitle, metaDescription: s.metaDescription, summary: s.summary,
            description: s.description, sortOrder: s.sortOrder, status: s.status,
          };
          await tx.service.upsert({ where: { slug: s.slug }, create: { slug: s.slug, ...data }, update: data });
        }

        const productId = new Map<string, string>();
        for (const p of catalog.products) {
          const data = {
            name: p.name, seoTitle: p.seoTitle, metaDescription: p.metaDescription, summary: p.summary,
            description: p.description, materials: p.materials, sortOrder: p.sortOrder, status: p.status,
            categoryId: categoryId.get(p.categorySlug)!,
          };
          const row = await tx.product.upsert({ where: { slug: p.slug }, create: { slug: p.slug, ...data }, update: data, select: { id: true } });
          productId.set(p.slug, row.id);

          // Las imágenes del producto son exactamente las del archivo, en su orden.
          const wanted = new Map(p.images.map((image) => [image.publicId, image]));
          await tx.productImage.deleteMany({ where: { productId: row.id, publicId: { notIn: [...wanted.keys()] } } });
          const existing = new Map((await tx.productImage.findMany({ where: { productId: row.id }, select: { id: true, publicId: true } })).map((i) => [i.publicId, i.id]));
          for (const image of p.images) {
            const imageData = { alt: image.alt, width: image.width, height: image.height, sortOrder: image.sortOrder };
            const id = existing.get(image.publicId);
            if (id) await tx.productImage.update({ where: { id }, data: imageData });
            else await tx.productImage.create({ data: { productId: row.id, publicId: image.publicId, ...imageData } });
          }
        }

        for (const item of catalog.gallery) {
          const data = {
            width: item.width, height: item.height, alt: item.alt, sortOrder: item.sortOrder, status: item.status,
            productId: item.productSlug ? productId.get(item.productSlug)! : null,
          };
          const found = await tx.galleryItem.findFirst({ where: { publicId: item.publicId }, select: { id: true } });
          if (found) await tx.galleryItem.update({ where: { id: found.id }, data });
          else await tx.galleryItem.create({ data: { publicId: item.publicId, ...data } });
        }
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  } catch (error) {
    await rollbackUploads(store!, uploaded, manifestPath, log);
    throw error;
  }

  // Las imágenes que dejan de usarse NO se borran ahora: la web publicada todavía las muestra.
  await addToManifest(manifestPath, plan.unused, 'unused');
  return { uploaded, unused: plan.unused };
}
