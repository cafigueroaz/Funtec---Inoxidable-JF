import type { RequestHandler } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { CategoryListResponseSchema } from './categories.schemas.js';
import { listCategories } from './categories.service.js';

export function categoriesController(prisma: PrismaClient): { list: RequestHandler } {
  return {
    list: async (_req, res) => {
      res.json(CategoryListResponseSchema.parse({ data: await listCategories(prisma) }));
    },
  };
}
