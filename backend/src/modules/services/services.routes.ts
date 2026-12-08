import { Router } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { servicesController } from './services.controller.js';

export function servicesRouter(prisma: PrismaClient): Router {
  const router = Router();
  router.get('/services', servicesController(prisma).list);
  return router;
}
