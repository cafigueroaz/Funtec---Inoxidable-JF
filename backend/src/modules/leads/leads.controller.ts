import type { RequestHandler } from 'express';
import type { Config } from '../../config/env.js';
import { HttpError } from '../../lib/http-error.js';
import type { PrismaClient } from '../../lib/prisma.js';
import { validatedOf } from '../../middlewares/validate.js';
import { HONEYPOT_FIELD, LeadInputSchema, LeadReceivedResponseSchema } from './leads.schemas.js';
import { createLead } from './leads.service.js';

const RECEIVED = LeadReceivedResponseSchema.parse({ data: { status: 'received' } });

export function leadsController(
  prisma: PrismaClient,
  config: Pick<Config, 'privacyPolicyVersion'>,
): { create: RequestHandler } {
  return {
    create: async (req, res) => {
      const input = validatedOf(res, 'body', LeadInputSchema);

      // Honeypot: se responde como si todo saliera bien, sin guardar ni notificar.
      if (input[HONEYPOT_FIELD]) {
        req.log?.info({ result: 'honeypot' }, 'lead received');
        res.status(201).json(RECEIVED);
        return;
      }

      // La página puede estar en caché con una política vieja: se pide recargar.
      if (input.policyVersion !== config.privacyPolicyVersion) {
        throw new HttpError(
          400,
          'POLICY_VERSION_MISMATCH',
          'La política de datos cambió. Recarga la página e inténtalo de nuevo.',
        );
      }

      const { leadId, created } = await createLead(prisma, input, config.privacyPolicyVersion);
      // Solo el id, el resultado y, si falla, el código de error: nunca datos personales.
      req.log?.info({ leadId, result: created ? 'created' : 'duplicate' }, 'lead received');
      res.status(201).json(RECEIVED);
    },
  };
}
