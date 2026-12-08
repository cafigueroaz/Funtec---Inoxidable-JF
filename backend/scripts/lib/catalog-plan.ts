import type { PrismaClient } from '../../src/lib/prisma.js';
import type { Catalog, ImageRef } from './catalog-load.js';

/** Lo que hay hoy en la base, en la forma mínima que se necesita para comparar. */
export type DbState = {
  categories: { slug: string; name: string; description: string | null; sortOrder: number; status: string }[];
  services: {
    slug: string; name: string; seoTitle: string; metaDescription: string; summary: string;
    description: string; sortOrder: number; status: string;
  }[];
  products: {
    slug: string; name: string; seoTitle: string; metaDescription: string; summary: string; description: string;
    categorySlug: string; materials: string[]; sortOrder: number; status: string;
    images: { publicId: string; alt: string; width: number; height: number; sortOrder: number }[];
  }[];
  gallery: {
    publicId: string; width: number; height: number; alt: string; sortOrder: number; status: string; productSlug: string | null;
  }[];
};

export async function readDbState(prisma: PrismaClient): Promise<DbState> {
  const [categories, services, products, gallery] = await Promise.all([
    prisma.category.findMany({ select: { slug: true, name: true, description: true, sortOrder: true, status: true } }),
    prisma.service.findMany({
      select: { slug: true, name: true, seoTitle: true, metaDescription: true, summary: true, description: true, sortOrder: true, status: true },
    }),
    prisma.product.findMany({
      select: {
        slug: true, name: true, seoTitle: true, metaDescription: true, summary: true, description: true,
        materials: true, sortOrder: true, status: true,
        category: { select: { slug: true } },
        images: { select: { publicId: true, alt: true, width: true, height: true, sortOrder: true } },
      },
    }),
    prisma.galleryItem.findMany({
      select: {
        publicId: true, width: true, height: true, alt: true, sortOrder: true, status: true,
        product: { select: { slug: true } },
      },
    }),
  ]);
  return {
    categories,
    services,
    products: products.map(({ category, ...product }) => ({ ...product, categorySlug: category.slug })),
    gallery: gallery.map(({ product, ...item }) => ({ ...item, productSlug: product?.slug ?? null })),
  };
}

export type Action = 'create' | 'update' | 'unchanged';
export type PlanEntry = { key: string; action: Action; fields: string[] };
export type MissingEntry = { kind: 'categoría' | 'servicio' | 'producto' | 'foto de galería'; key: string };
export type UploadItem = ImageRef & { publicId: string };

export type Plan = {
  categories: PlanEntry[];
  services: PlanEntry[];
  products: PlanEntry[];
  gallery: PlanEntry[];
  /** Está en la base, no está en el archivo y no está archivado: el script se detiene hasta resolverlo. */
  missing: MissingEntry[];
  /** Imágenes que todavía no están en la base y hay que subir a Cloudinary. */
  uploads: UploadItem[];
  /** Imágenes que la base deja de usar: se listan, no se borran (la web publicada aún las muestra). */
  unused: string[];
  hasChanges: boolean;
};

function compare<D extends { key: string }>(
  desired: D[],
  current: Map<string, Record<string, unknown>>,
  fieldsOf: (desired: D, current: Record<string, unknown>) => string[],
): PlanEntry[] {
  return desired.map((entry) => {
    const existing = current.get(entry.key);
    if (!existing) return { key: entry.key, action: 'create' as const, fields: [] };
    const fields = fieldsOf(entry, existing);
    return { key: entry.key, action: fields.length > 0 ? ('update' as const) : ('unchanged' as const), fields };
  });
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/** Compara el catálogo del archivo con la base. Función pura: no toca nada. */
export function buildPlan(catalog: Catalog, db: DbState): Plan {
  const dbCategories = new Map(db.categories.map((row) => [row.slug, row as Record<string, unknown>]));
  const dbServices = new Map(db.services.map((row) => [row.slug, row as Record<string, unknown>]));
  const dbProducts = new Map(db.products.map((row) => [row.slug, row]));
  const dbGallery = new Map(db.gallery.map((row) => [row.publicId, row as Record<string, unknown>]));

  const categories = compare(
    catalog.categories.map((c) => ({ key: c.slug, ...c })),
    dbCategories,
    (d, c) => {
      const fields = (['name', 'sortOrder', 'status'] as const).filter((key) => d[key] !== c[key]) as string[];
      // description es opcional: ausente en el archivo equivale a null en la base.
      if ((d.description ?? null) !== c['description']) fields.push('description');
      return fields;
    },
  );

  const serviceKeys = ['name', 'seoTitle', 'metaDescription', 'summary', 'description', 'sortOrder', 'status'] as const;
  const services = compare(
    catalog.services.map((s) => ({ key: s.slug, ...s })),
    dbServices,
    (d, c) => serviceKeys.filter((key) => (d as Record<string, unknown>)[key] !== c[key]),
  );

  const productKeys = ['name', 'seoTitle', 'metaDescription', 'summary', 'description', 'sortOrder', 'status'] as const;
  const products: PlanEntry[] = catalog.products.map((product) => {
    const current = dbProducts.get(product.slug);
    if (!current) return { key: product.slug, action: 'create', fields: [] };
    const fields: string[] = productKeys.filter((key) => product[key] !== current[key]);
    if (product.categorySlug !== current.categorySlug) fields.push('categoría');
    if (!sameSet(product.materials, current.materials)) fields.push('materiales');
    const wanted = product.images.map((i) => `${i.publicId}|${i.alt}|${i.sortOrder}|${i.width}|${i.height}`);
    const have = current.images
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((i) => `${i.publicId}|${i.alt}|${i.sortOrder}|${i.width}|${i.height}`);
    if (wanted.join('\n') !== have.join('\n')) fields.push('imágenes');
    return { key: product.slug, action: fields.length > 0 ? 'update' : 'unchanged', fields };
  });

  const gallery: PlanEntry[] = catalog.gallery.map((item) => {
    const current = dbGallery.get(item.publicId);
    if (!current) return { key: item.publicId, action: 'create', fields: [] };
    const fields = (['alt', 'sortOrder', 'status', 'width', 'height'] as const).filter(
      (key) => (item as Record<string, unknown>)[key] !== current[key],
    ) as string[];
    if ((item.productSlug ?? null) !== current['productSlug']) fields.push('producto');
    return { key: item.publicId, action: fields.length > 0 ? 'update' : 'unchanged', fields };
  });

  // Lo que está en la base y no en el archivo. Lo archivado ya está "resuelto".
  const missing: MissingEntry[] = [];
  const fileCategories = new Set(catalog.categories.map((c) => c.slug));
  const fileServices = new Set(catalog.services.map((s) => s.slug));
  const fileProducts = new Set(catalog.products.map((p) => p.slug));
  const fileGallery = new Set(catalog.gallery.map((g) => g.publicId));
  for (const row of db.categories) if (!fileCategories.has(row.slug) && row.status !== 'ARCHIVED') missing.push({ kind: 'categoría', key: row.slug });
  for (const row of db.services) if (!fileServices.has(row.slug) && row.status !== 'ARCHIVED') missing.push({ kind: 'servicio', key: row.slug });
  for (const row of db.products) if (!fileProducts.has(row.slug) && row.status !== 'ARCHIVED') missing.push({ kind: 'producto', key: row.slug });
  for (const row of db.gallery) if (!fileGallery.has(row.publicId) && row.status !== 'ARCHIVED') missing.push({ kind: 'foto de galería', key: row.publicId });

  // Imágenes por subir: las que el archivo pide y la base todavía no tiene.
  const known = new Set<string>([...db.products.flatMap((p) => p.images.map((i) => i.publicId)), ...db.gallery.map((g) => g.publicId)]);
  const uploads = new Map<string, UploadItem>();
  for (const product of catalog.products) {
    for (const image of product.images) if (!known.has(image.publicId)) uploads.set(image.publicId, image);
  }
  for (const item of catalog.gallery) {
    if (item.image && !known.has(item.publicId)) uploads.set(item.publicId, { ...item.image, publicId: item.publicId });
  }

  // Imágenes que dejan de usarse: estaban en un producto del archivo y ya no.
  const stillUsed = new Set<string>([
    ...catalog.products.flatMap((p) => p.images.map((i) => i.publicId)),
    ...catalog.gallery.map((g) => g.publicId),
  ]);
  const unused = new Set<string>();
  for (const product of catalog.products) {
    for (const image of dbProducts.get(product.slug)?.images ?? []) if (!stillUsed.has(image.publicId)) unused.add(image.publicId);
  }

  const all = [...categories, ...services, ...products, ...gallery];
  return {
    categories,
    services,
    products,
    gallery,
    missing,
    uploads: [...uploads.values()],
    unused: [...unused].sort(),
    hasChanges: all.some((entry) => entry.action !== 'unchanged'),
  };
}
