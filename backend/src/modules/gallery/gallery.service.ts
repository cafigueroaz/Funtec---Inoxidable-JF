import { paginationArgs, paginationMeta, type PaginationMeta } from '../../lib/pagination.js';
import type { PrismaClient } from '../../lib/prisma.js';
import type { GalleryItem, GalleryQuery } from './gallery.schemas.js';

/** Galería publicada y paginada. El producto relacionado solo se menciona si está publicado. */
export async function listGallery(
  prisma: PrismaClient,
  query: GalleryQuery,
): Promise<{ data: GalleryItem[]; meta: PaginationMeta }> {
  const where = { status: 'PUBLISHED' } as const;
  const [rows, total] = await prisma.$transaction([
    prisma.galleryItem.findMany({
      where,
      select: {
        publicId: true,
        width: true,
        height: true,
        alt: true,
        product: { select: { slug: true, status: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      ...paginationArgs(query),
    }),
    prisma.galleryItem.count({ where }),
  ]);

  const data = rows.map(({ product, ...item }) => ({
    ...item,
    productSlug: product?.status === 'PUBLISHED' ? product.slug : null,
  }));
  return { data, meta: paginationMeta(query, total) };
}
