import type { PrismaClient } from '../../lib/prisma.js';
import type { Service } from './services.schemas.js';

/** Servicios publicados, en el orden del catálogo. */
export function listServices(prisma: PrismaClient): Promise<Service[]> {
  return prisma.service.findMany({
    where: { status: 'PUBLISHED' },
    select: { slug: true, name: true, seoTitle: true, metaDescription: true, summary: true, description: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  });
}
