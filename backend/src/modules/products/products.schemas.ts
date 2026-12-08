import { z } from 'zod';
import { PaginationMetaSchema, paginationShape } from '../../lib/pagination.js';
import { SlugSchema } from '../../lib/slug.js';

/** Entrada de GET /products: `?page=1&limit=12&category=<slug>`. Cualquier otro parámetro se rechaza. */
export const ProductListQuerySchema = z.strictObject({ ...paginationShape, category: SlugSchema.optional() });
export type ProductListQuery = z.output<typeof ProductListQuerySchema>;

/** Entrada de GET /products/:slug. */
export const ProductParamsSchema = z.strictObject({ slug: SlugSchema });

export const MaterialSchema = z.enum(['STAINLESS_STEEL', 'PAINTED_IRON', 'ALUMINUM', 'OTHER']);

export const ProductImageSchema = z.strictObject({
  publicId: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  alt: z.string(),
});

/**
 * Salida de un producto en la lista. Incluye `materials` para que el frontend aplique la regla de
 * materiales de la marca (destacar el inoxidable sin atribuírselo a lo que no lo es).
 */
export const ProductSummarySchema = z.strictObject({
  slug: z.string(),
  name: z.string(),
  seoTitle: z.string(),
  metaDescription: z.string(),
  summary: z.string(),
  materials: z.array(MaterialSchema),
  category: z.strictObject({ slug: z.string(), name: z.string() }),
  images: z.array(ProductImageSchema),
});

/** Salida del detalle: lo mismo que la lista más la descripción larga. */
export const ProductDetailSchema = ProductSummarySchema.extend({ description: z.string() });

export const ProductListResponseSchema = z.strictObject({
  data: z.array(ProductSummarySchema),
  meta: PaginationMetaSchema,
});

export const ProductDetailResponseSchema = z.strictObject({ data: ProductDetailSchema });

export type ProductSummary = z.infer<typeof ProductSummarySchema>;
export type ProductDetail = z.infer<typeof ProductDetailSchema>;
