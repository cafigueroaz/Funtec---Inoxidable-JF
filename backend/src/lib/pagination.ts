import { z } from 'zod';

export const DEFAULT_LIMIT = 12;
export const MAX_LIMIT = 50;

const integerString = (message: string) => z.string().regex(/^\d+$/, message).transform(Number);

/** `?page=1&limit=12`, con máximo 50. Se mezcla con otros filtros en un `z.strictObject`. */
export const paginationShape = {
  page: integerString('debe ser un entero positivo')
    .pipe(z.number().int().min(1, 'debe ser al menos 1').max(10_000, 'es demasiado grande'))
    .default(1),
  limit: integerString('debe ser un entero positivo')
    .pipe(z.number().int().min(1, 'debe ser al menos 1').max(MAX_LIMIT, `el máximo es ${MAX_LIMIT}`))
    .default(DEFAULT_LIMIT),
};

export type Pagination = { page: number; limit: number };

export const PaginationMetaSchema = z.strictObject({
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export function paginationArgs({ page, limit }: Pagination): { skip: number; take: number } {
  return { skip: (page - 1) * limit, take: limit };
}

export function paginationMeta({ page, limit }: Pagination, total: number): PaginationMeta {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}
