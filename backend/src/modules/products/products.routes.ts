import { Router } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { validate } from '../../middlewares/validate.js';
import { productsController } from './products.controller.js';
import { ProductListQuerySchema, ProductParamsSchema } from './products.schemas.js';

export function productsRouter(prisma: PrismaClient): Router {
  const router = Router();
  const controller = productsController(prisma);
  router.get('/products', validate({ query: ProductListQuerySchema }), controller.list);
  router.get('/products/:slug', validate({ params: ProductParamsSchema }), controller.detail);
  return router;
}
