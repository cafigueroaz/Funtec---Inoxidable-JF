import { Router } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { validate } from '../../middlewares/validate.js';
import { galleryController } from './gallery.controller.js';
import { GalleryQuerySchema } from './gallery.schemas.js';

export function galleryRouter(prisma: PrismaClient): Router {
  const router = Router();
  router.get('/gallery', validate({ query: GalleryQuerySchema }), galleryController(prisma).list);
  return router;
}
