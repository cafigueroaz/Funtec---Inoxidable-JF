import { z } from 'zod';
import { PaginationMetaSchema, paginationShape } from '../../lib/pagination.js';

/** Entrada de GET /gallery: `?page=1&limit=12`. Cualquier otro parámetro se rechaza. */
export const GalleryQuerySchema = z.strictObject({ ...paginationShape });
export type GalleryQuery = z.output<typeof GalleryQuerySchema>;

export const GalleryItemSchema = z.strictObject({
  publicId: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  alt: z.string(),
  /** Slug del producto relacionado, solo si ese producto está publicado. */
  productSlug: z.string().nullable(),
});

export const GalleryListResponseSchema = z.strictObject({
  data: z.array(GalleryItemSchema),
  meta: PaginationMetaSchema,
});

export type GalleryItem = z.infer<typeof GalleryItemSchema>;
