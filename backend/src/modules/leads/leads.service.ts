import { HttpError } from '../../lib/http-error.js';
import { computeDedupeHash } from '../../lib/lead-hash.js';
import type { PrismaClient } from '../../lib/prisma.js';
import type { LeadInput } from './leads.schemas.js';

/** Ventana de duplicados (decidida): 30 minutos. */
export const DEDUPE_WINDOW_MS = 30 * 60 * 1000;

export type CreateLeadResult = { leadId: string; created: boolean };

async function findPublishedId(
  prisma: PrismaClient,
  kind: 'product' | 'service',
  slug: string,
): Promise<string> {
  const row =
    kind === 'product'
      ? await prisma.product.findFirst({ where: { slug, status: 'PUBLISHED' }, select: { id: true } })
      : await prisma.service.findFirst({ where: { slug, status: 'PUBLISHED' }, select: { id: true } });
  if (!row) {
    const field = kind === 'product' ? 'productSlug' : 'serviceSlug';
    throw new HttpError(400, 'VALIDATION_ERROR', 'Datos inválidos', [
      { field, message: 'no existe o no está disponible' },
    ]);
  }
  return row.id;
}

/**
 * Guarda una cotización con la protección de duplicados atómica (postgresql-prisma):
 * en una transacción, un bloqueo por huella, la búsqueda en la ventana de 30 minutos y el
 * inserto con la notificación pendiente. Diez envíos idénticos en paralelo dejan una sola fila.
 * La API no envía correos: el worker se encarga después.
 */
export async function createLead(
  prisma: PrismaClient,
  input: LeadInput,
  policyVersion: string,
  now: Date = new Date(),
): Promise<CreateLeadResult> {
  const productId = input.productSlug ? await findPublishedId(prisma, 'product', input.productSlug) : undefined;
  const serviceId = input.serviceSlug ? await findPublishedId(prisma, 'service', input.serviceSlug) : undefined;

  const target = productId
    ? ({ kind: 'product', id: productId } as const)
    : serviceId
      ? ({ kind: 'service', id: serviceId } as const)
      : null;
  const dedupeHash = computeDedupeHash({
    phone: input.phone,
    target,
    message: input.message,
    marketingConsent: input.acceptsMarketing,
  });

  return prisma.$transaction(
    async (tx) => {
      // El bloqueo es de transacción: se libera solo al confirmar o deshacer, y funciona con un pooler.
      // `::text` evita que Prisma intente leer una columna de tipo void.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dedupeHash}, 0))::text AS locked`;

      const existing = await tx.lead.findFirst({
        where: { dedupeHash, createdAt: { gt: new Date(now.getTime() - DEDUPE_WINDOW_MS) } },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) return { leadId: existing.id, created: false };

      const lead = await tx.lead.create({
        data: {
          name: input.name,
          phone: input.phone,
          email: input.email ?? null,
          vehicleBrand: input.vehicleBrand ?? null,
          vehicleModel: input.vehicleModel ?? null,
          productId: productId ?? null,
          serviceId: serviceId ?? null,
          message: input.message,
          // Las fechas y versiones de los dos consentimientos las pone el servidor, nunca el navegador.
          consentAt: now,
          policyVersion,
          marketingConsent: input.acceptsMarketing,
          marketingConsentAt: input.acceptsMarketing ? now : null,
          marketingPolicyVersion: input.acceptsMarketing ? policyVersion : null,
          dedupeHash,
          notificationNextAt: now,
          createdAt: now,
        },
        select: { id: true },
      });
      return { leadId: lead.id, created: true };
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}
