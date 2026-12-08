import type { RequestHandler } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { validatedOf } from '../../middlewares/validate.js';
import {
  ProductDetailResponseSchema,
  ProductListQuerySchema,
  ProductListResponseSchema,
  ProductParamsSchema,
} from './products.schemas.js';
import { getProductBySlug, listProducts } from './products.service.js';

export function productsController(prisma: PrismaClient): { list: RequestHandler; detail: RequestHandler } {
  return {
    list: async (_req, res) => {
      const query = validatedOf(res, 'query', ProductListQuerySchema);
      res.json(ProductListResponseSchema.parse(await listProducts(prisma, query)));
    },
    detail: async (_req, res) => {
      const { slug } = validatedOf(res, 'params', ProductParamsSchema);
      res.json(ProductDetailResponseSchema.parse({ data: await getProductBySlug(prisma, slug) }));
    },
  };
}
