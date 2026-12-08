import { Router } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { categoriesController } from './categories.controller.js';

export function categoriesRouter(prisma: PrismaClient): Router {
  const router = Router();
  router.get('/categories', categoriesController(prisma).list);
  return router;
}
