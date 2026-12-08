import { HttpError } from '../../lib/http-error.js';
import { paginationArgs, paginationMeta, type PaginationMeta } from '../../lib/pagination.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../lib/prisma.js';
import type { ProductDetail, ProductListQuery, ProductSummary } from './products.schemas.js';

// `select` explícito: nunca se devuelven ids, estados, fechas ni campos internos.
const summarySelect = {
  slug: true,
  name: true,
  seoTitle: true,
  metaDescription: true,
  summary: true,
  materials: true,
  category: { select: { slug: true, name: true } },
  images: {
    select: { publicId: true, width: true, height: true, alt: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ProductSelect;

const productOrder: Prisma.ProductOrderByWithRelationInput[] = [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }];

/** Solo lo publicado, y solo si su categoría también está publicada. */
const visible = { status: 'PUBLISHED', category: { status: 'PUBLISHED' } } satisfies Prisma.ProductWhereInput;

export async function listProducts(
  prisma: PrismaClient,
  query: ProductListQuery,
): Promise<{ data: ProductSummary[]; meta: PaginationMeta }> {
  const where: Prisma.ProductWhereInput = {
    status: visible.status,
    category: query.category ? { ...visible.category, slug: query.category } : visible.category,
  };
  const [data, total] = await prisma.$transaction([
    prisma.product.findMany({ where, select: summarySelect, orderBy: productOrder, ...paginationArgs(query) }),
    prisma.product.count({ where }),
  ]);
  return { data, meta: paginationMeta(query, total) };
}

export async function getProductBySlug(prisma: PrismaClient, slug: string): Promise<ProductDetail> {
  const product = await prisma.product.findFirst({
    where: { slug, ...visible },
    select: { ...summarySelect, description: true },
  });
  if (!product) throw new HttpError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return product;
}
