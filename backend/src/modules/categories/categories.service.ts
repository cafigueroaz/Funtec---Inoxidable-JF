import type { PrismaClient } from '../../lib/prisma.js';
import type { Category } from './categories.schemas.js';

/** Categorías publicadas, en el orden del catálogo. `select` explícito: nunca campos internos. */
export function listCategories(prisma: PrismaClient): Promise<Category[]> {
  return prisma.category.findMany({
    where: { status: 'PUBLISHED' },
    select: { slug: true, name: true, description: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  });
}
