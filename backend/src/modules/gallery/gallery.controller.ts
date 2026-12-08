import type { RequestHandler } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { validatedOf } from '../../middlewares/validate.js';
import { GalleryListResponseSchema, GalleryQuerySchema } from './gallery.schemas.js';
import { listGallery } from './gallery.service.js';

export function galleryController(prisma: PrismaClient): { list: RequestHandler } {
  return {
    list: async (_req, res) => {
      const query = validatedOf(res, 'query', GalleryQuerySchema);
      res.json(GalleryListResponseSchema.parse(await listGallery(prisma, query)));
    },
  };
}
