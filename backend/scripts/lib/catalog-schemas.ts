import { z } from 'zod';
import { SLUG_PATTERN } from '../../src/lib/slug.js';
import { cleanLine, cleanMultiline } from '../../src/lib/text.js';

// Esquemas de los archivos de backend/data/catalog/ (categories.json, services.json, products.json y
// gallery.json). Los límites son los de la base (schema.prisma) y son ESTRICTOS: un campo desconocido
// o un texto demasiado largo detiene la carga antes de tocar nada.

/**
 * Regla de marca (funtec-brand): nunca se escribe el grado del acero. Detecta las formas habituales
 * ("acero inoxidable 304", "AISI 316", "304 inox", "18/8"). Si algún día hay un falso positivo, se
 * reformula el texto: es preferible a publicar un grado.
 */
const GRADES = '(?:201|202|301|304|309|310|316|321|409|410|430|440)L?';
const STEEL_GRADE = new RegExp(
  [
    String.raw`\b(?:AISI|SAE)\s*-?\s*\d{3}`,
    String.raw`\b(?:inox\w*|acero|stainless)\s+(?:tipo\s+|grado\s+)?${GRADES}\b`,
    String.raw`\b${GRADES}\s+(?:inox\w*|stainless)`,
    String.raw`\b18\s*[/-]\s*(?:8|10)\b`,
  ].join('|'),
  'i',
);

const noSteelGrade = (value: string) => !STEEL_GRADE.test(value);
const GRADE_MESSAGE = 'no debe escribir el grado del acero (regla de marca)';

const line = (max: number) =>
  z
    .string()
    .transform(cleanLine)
    .pipe(z.string().min(1, 'no puede estar vacío').max(max, `máximo ${max} caracteres`).refine(noSteelGrade, GRADE_MESSAGE));

const longText = (max: number) =>
  z
    .string()
    .transform(cleanMultiline)
    .pipe(z.string().min(1, 'no puede estar vacío').max(max, `máximo ${max} caracteres`).refine(noSteelGrade, GRADE_MESSAGE));

const slug = (max: number) =>
  z.string().max(max, `máximo ${max} caracteres`).regex(SLUG_PATTERN, 'solo minúsculas, números y guiones (sin tildes ni espacios)');

const sortOrder = z.number().int('debe ser un entero').min(0, 'no puede ser negativo').max(100_000).default(0);
const status = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED'], 'debe ser DRAFT, PUBLISHED o ARCHIVED').default('DRAFT');
const material = z.enum(['STAINLESS_STEEL', 'PAINTED_IRON', 'ALUMINUM', 'OTHER'], 'material no válido');

// Ruta de una imagen dentro de CATALOG_IMAGES_DIR: relativa, con "/" y sin salirse de la carpeta.
// Es una barrera de forma; la comprobación definitiva (ruta resuelta) está en catalog-load.ts.
const imageFile = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => !/^([a-zA-Z]:|[\\/])/.test(value) && !value.includes('\\') && !value.split('/').includes('..'), {
    message: 'debe ser una ruta relativa con "/" dentro de la carpeta de imágenes (sin "..")',
  })
  .refine((value) => /\.(jpe?g|png|webp)$/i.test(value), { message: 'debe ser un archivo .jpg, .jpeg, .png o .webp' });

const alt = line(160);

export const CategoryEntrySchema = z.strictObject({
  slug: slug(80),
  name: line(80),
  description: line(300).optional(),
  sortOrder,
  status,
});

export const ServiceEntrySchema = z.strictObject({
  slug: slug(120),
  name: line(120),
  seoTitle: line(70),
  metaDescription: line(160),
  summary: line(300),
  description: longText(10_000),
  sortOrder,
  status,
});

export const ProductImageEntrySchema = z.strictObject({ file: imageFile, alt });

export const ProductEntrySchema = z.strictObject({
  slug: slug(120),
  name: line(120),
  seoTitle: line(70),
  metaDescription: line(160),
  summary: line(300),
  description: longText(10_000),
  categorySlug: slug(80),
  materials: z
    .array(material)
    .min(1, 'declara al menos un material')
    .refine((list) => new Set(list).size === list.length, 'materiales repetidos'),
  sortOrder,
  status,
  /** El orden de la lista es el orden en la web. */
  images: z.array(ProductImageEntrySchema).max(20, 'máximo 20 imágenes por producto').default([]),
});

// Una foto de la galería: o un archivo nuevo (`file`) o una ya subida (`publicId`, con sus medidas).
// La segunda forma existe para poder ARCHIVAR un elemento que ya está en la base.
export const GalleryEntrySchema = z
  .strictObject({
    file: imageFile.optional(),
    publicId: z.string().min(1).max(200).optional(),
    width: z.number().int().min(1).max(12_000).optional(),
    height: z.number().int().min(1).max(12_000).optional(),
    alt,
    productSlug: slug(120).optional(),
    sortOrder,
    status,
  })
  .superRefine((entry, ctx) => {
    if (Boolean(entry.file) === Boolean(entry.publicId)) {
      ctx.addIssue({ code: 'custom', path: [], message: 'indica exactamente uno: "file" (foto nueva) o "publicId" (foto ya subida)' });
    }
    if (entry.publicId && (entry.width === undefined || entry.height === undefined)) {
      ctx.addIssue({ code: 'custom', path: ['width'], message: 'con "publicId" hacen falta "width" y "height"' });
    }
    if (entry.file && (entry.width !== undefined || entry.height !== undefined)) {
      ctx.addIssue({ code: 'custom', path: ['width'], message: 'con "file" las medidas se leen de la imagen: quita "width" y "height"' });
    }
  });

export type CategoryEntry = z.infer<typeof CategoryEntrySchema>;
export type ServiceEntry = z.infer<typeof ServiceEntrySchema>;
export type ProductEntry = z.infer<typeof ProductEntrySchema>;
export type GalleryEntry = z.infer<typeof GalleryEntrySchema>;

export const CATALOG_FILES = {
  categories: { file: 'categories.json', schema: z.array(CategoryEntrySchema) },
  services: { file: 'services.json', schema: z.array(ServiceEntrySchema) },
  products: { file: 'products.json', schema: z.array(ProductEntrySchema) },
  gallery: { file: 'gallery.json', schema: z.array(GalleryEntrySchema) },
} as const;
