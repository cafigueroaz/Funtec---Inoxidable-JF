import { z } from 'zod';

/** Salida de GET /services. */
export const ServiceSchema = z.strictObject({
  slug: z.string(),
  name: z.string(),
  seoTitle: z.string(),
  metaDescription: z.string(),
  summary: z.string(),
  description: z.string(),
});

export const ServiceListResponseSchema = z.strictObject({ data: z.array(ServiceSchema) });

export type Service = z.infer<typeof ServiceSchema>;
