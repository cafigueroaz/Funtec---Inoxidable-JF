import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { z } from 'zod';
import {
  CATALOG_FILES,
  type CategoryEntry,
  type GalleryEntry,
  type ProductEntry,
  type ServiceEntry,
} from './catalog-schemas.js';
import { ImageError, readImageInfo } from './image-info.js';

export type ImageRef = {
  /** Ruta tal como está escrita en el archivo de datos. */
  file: string;
  absPath: string;
  /** Primeros 20 caracteres del SHA-256 del contenido: hace determinista el public_id. */
  hash: string;
  width: number;
  height: number;
  bytes: number;
};

export type ProductImage = ImageRef & { publicId: string; alt: string; sortOrder: number };
export type CatalogProduct = Omit<ProductEntry, 'images'> & { images: ProductImage[] };
export type CatalogGalleryItem = {
  publicId: string;
  width: number;
  height: number;
  alt: string;
  productSlug: string | undefined;
  sortOrder: number;
  status: GalleryEntry['status'];
  /** Solo si la foto es nueva (entró por "file"): el archivo que hay que subir. */
  image: ImageRef | undefined;
};

export type Catalog = {
  categories: CategoryEntry[];
  services: ServiceEntry[];
  products: CatalogProduct[];
  gallery: CatalogGalleryItem[];
};

export type LoadResult = { ok: true; catalog: Catalog } | { ok: false; errors: string[] };

/** public_id determinista: volver a correr el script nunca duplica una imagen. */
export const productImagePublicId = (productSlug: string, hash: string) => `funtec/${productSlug}/${hash}`;
export const galleryImagePublicId = (hash: string) => `funtec/gallery/${hash}`;

function describeIssues(label: string, issues: z.core.$ZodIssue[], entries: unknown): string[] {
  return issues.map((issue) => {
    const [index, ...rest] = issue.path;
    let where = label;
    if (typeof index === 'number') {
      const entry = Array.isArray(entries) ? (entries[index] as { slug?: unknown; alt?: unknown } | undefined) : undefined;
      const id = typeof entry?.slug === 'string' ? ` (${entry.slug})` : '';
      where += ` › elemento ${index + 1}${id}`;
    }
    if (rest.length > 0) where += ` › ${rest.join('.')}`;
    return `${where}: ${issue.message}`;
  });
}

async function readJsonFile(dir: string, name: string, errors: string[]): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path.join(dir, name), 'utf8');
  } catch {
    errors.push(`${name}: no existe en ${dir}`);
    return undefined;
  }
  if (text.trim() === '') {
    errors.push(`${name}: el archivo está vacío`);
    return undefined;
  }
  try {
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (error) {
    errors.push(`${name}: no es JSON válido (${error instanceof SyntaxError ? error.message : 'error de lectura'})`);
    return undefined;
  }
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) (seen.has(value) ? repeated : seen).add(value);
  return [...repeated];
}

/**
 * Lee y valida TODO el catálogo antes de que nada toque la base ni Cloudinary. Junta todos los
 * errores en una sola pasada. Un archivo vacío, ausente, incompleto o mal formado devuelve errores y
 * ningún catálogo: así un archivo recortado no puede vaciar el sitio.
 */
export async function loadCatalog(options: { dir: string; imagesDir: string }): Promise<LoadResult> {
  const errors: string[] = [];
  const raw: Record<string, unknown> = {};
  for (const [key, { file }] of Object.entries(CATALOG_FILES)) raw[key] = await readJsonFile(options.dir, file, errors);

  const parsed: {
    categories?: CategoryEntry[];
    services?: ServiceEntry[];
    products?: ProductEntry[];
    gallery?: GalleryEntry[];
  } = {};
  for (const [key, { file, schema }] of Object.entries(CATALOG_FILES)) {
    const value = raw[key];
    if (value === undefined) continue;
    const result = schema.safeParse(value);
    if (result.success) (parsed as Record<string, unknown>)[key] = result.data;
    else errors.push(...describeIssues(file, result.error.issues, value));
  }
  if (errors.length > 0 || !parsed.categories || !parsed.services || !parsed.products || !parsed.gallery) {
    return { ok: false, errors };
  }
  const { categories, services, products, gallery } = parsed;

  if (categories.length + services.length + products.length + gallery.length === 0) {
    return { ok: false, errors: ['El catálogo está vacío: los cuatro archivos son listas vacías.'] };
  }

  // Referencias y unicidad.
  for (const [label, list] of [
    ['categories.json', categories],
    ['services.json', services],
    ['products.json', products],
  ] as const) {
    for (const slug of duplicates(list.map((entry) => entry.slug))) errors.push(`${label}: el slug "${slug}" está repetido`);
  }
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));
  const productSlugs = new Set(products.map((product) => product.slug));
  for (const product of products) {
    const category = categoryBySlug.get(product.categorySlug);
    if (!category) {
      errors.push(`products.json › ${product.slug}: la categoría "${product.categorySlug}" no está en categories.json`);
    } else if (product.status === 'PUBLISHED') {
      if (category.status !== 'PUBLISHED') {
        errors.push(`products.json › ${product.slug}: está PUBLISHED pero su categoría "${category.slug}" no`);
      }
      if (product.images.length === 0) errors.push(`products.json › ${product.slug}: un producto PUBLISHED necesita al menos una imagen`);
    }
  }
  gallery.forEach((item, index) => {
    if (item.productSlug && !productSlugs.has(item.productSlug)) {
      errors.push(`gallery.json › elemento ${index + 1}: el producto "${item.productSlug}" no está en products.json`);
    }
  });

  // Imágenes: existen, son JPG/PNG/WebP, pesan lo razonable. Cada archivo se lee una sola vez.
  const root = path.resolve(options.imagesDir);
  const cache = new Map<string, ImageRef | string>();
  async function resolveImage(file: string): Promise<ImageRef | string> {
    const absPath = path.resolve(root, file);
    const relative = path.relative(root, absPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return 'la ruta se sale de la carpeta de imágenes';
    const cached = cache.get(absPath);
    if (cached) return cached;
    let result: ImageRef | string;
    try {
      const buffer = await readFile(absPath);
      const info = readImageInfo(buffer);
      result = {
        file,
        absPath,
        hash: createHash('sha256').update(buffer).digest('hex').slice(0, 20),
        width: info.width,
        height: info.height,
        bytes: buffer.length,
      };
    } catch (error) {
      result = error instanceof ImageError ? error.message : 'no se pudo leer el archivo (¿existe en CATALOG_IMAGES_DIR?)';
    }
    cache.set(absPath, result);
    return result;
  }

  const catalogProducts: CatalogProduct[] = [];
  for (const product of products) {
    const images: ProductImage[] = [];
    for (const [index, entry] of product.images.entries()) {
      const image = await resolveImage(entry.file);
      if (typeof image === 'string') {
        errors.push(`products.json › ${product.slug} › imagen ${index + 1} (${entry.file}): ${image}`);
        continue;
      }
      images.push({ ...image, publicId: productImagePublicId(product.slug, image.hash), alt: entry.alt, sortOrder: index });
    }
    for (const publicId of duplicates(images.map((image) => image.publicId))) {
      errors.push(`products.json › ${product.slug}: la misma imagen aparece dos veces (${publicId})`);
    }
    catalogProducts.push({ ...product, images });
  }

  const catalogGallery: CatalogGalleryItem[] = [];
  for (const [index, item] of gallery.entries()) {
    const where = `gallery.json › elemento ${index + 1}`;
    if (item.file) {
      const image = await resolveImage(item.file);
      if (typeof image === 'string') {
        errors.push(`${where} (${item.file}): ${image}`);
        continue;
      }
      catalogGallery.push({
        publicId: galleryImagePublicId(image.hash),
        width: image.width,
        height: image.height,
        alt: item.alt,
        productSlug: item.productSlug,
        sortOrder: item.sortOrder,
        status: item.status,
        image,
      });
    } else {
      catalogGallery.push({
        publicId: item.publicId!,
        width: item.width!,
        height: item.height!,
        alt: item.alt,
        productSlug: item.productSlug,
        sortOrder: item.sortOrder,
        status: item.status,
        image: undefined,
      });
    }
  }
  for (const publicId of duplicates(catalogGallery.map((item) => item.publicId))) {
    errors.push(`gallery.json: la misma foto aparece dos veces (${publicId})`);
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, catalog: { categories, services, products: catalogProducts, gallery: catalogGallery } };
}
