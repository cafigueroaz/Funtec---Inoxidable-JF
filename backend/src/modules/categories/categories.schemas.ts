import { z } from 'zod';

/** Salida de GET /categories. Solo lo que necesita la web: nada de ids, fechas ni estados. */
export const CategorySchema = z.strictObject({
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
});

export const CategoryListResponseSchema = z.strictObject({ data: z.array(CategorySchema) });

export type Category = z.infer<typeof CategorySchema>;
