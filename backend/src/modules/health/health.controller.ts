import type { RequestHandler } from 'express';
import { HealthResponseSchema } from './health.schemas.js';

export const getHealth: RequestHandler = (_req, res) => {
  res.set('Cache-Control', 'no-store').json(HealthResponseSchema.parse({ data: { status: 'ok' } }));
};
