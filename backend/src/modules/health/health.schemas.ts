import { z } from 'zod';

/** Salida de GET /api/v1/health. Solo el estado: nada de versión, entorno ni base de datos. */
export const HealthResponseSchema = z.strictObject({
  data: z.strictObject({ status: z.literal('ok') }),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
