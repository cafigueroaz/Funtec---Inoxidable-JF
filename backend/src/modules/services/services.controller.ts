import type { RequestHandler } from 'express';
import type { PrismaClient } from '../../lib/prisma.js';
import { ServiceListResponseSchema } from './services.schemas.js';
import { listServices } from './services.service.js';

export function servicesController(prisma: PrismaClient): { list: RequestHandler } {
  return {
    list: async (_req, res) => {
      res.json(ServiceListResponseSchema.parse({ data: await listServices(prisma) }));
    },
  };
}
