import type { PrismaClient } from '../../src/lib/prisma.js';
import { normalizeColombianPhone } from '../../src/lib/phone.js';

// scripts/leads.ts: las ÚNICAS funciones aprobadas son consultar, filtrar, marcar como contactada y
// registrar el retiro del consentimiento comercial. Nada cierra, borra ni modifica una cotización
// de otra forma. Los datos se muestran en la terminal; nunca se exportan a archivos.

export class LeadsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LeadsError';
  }
}

export const LEAD_STATUSES = ['PENDING', 'CONTACTED', 'CLOSED'] as const;
export const NOTIFICATION_STATUSES = ['PENDING', 'SENDING', 'SENT', 'FAILED'] as const;
export const MARKETING_FILTERS = ['yes', 'no', 'withdrawn'] as const;

export type LeadFilters = {
  status?: (typeof LEAD_STATUSES)[number];
  notification?: (typeof NOTIFICATION_STATUSES)[number];
  /** Desde esta fecha (incluida). */
  from?: Date;
  /** Hasta esta fecha (excluida). */
  to?: Date;
  productSlug?: string;
  serviceSlug?: string;
  marketing?: (typeof MARKETING_FILTERS)[number];
  limit: number;
};

const leadSelect = {
  id: true, name: true, phone: true, email: true, vehicleBrand: true, vehicleModel: true, message: true,
  status: true, contactedAt: true,
  consentAt: true, policyVersion: true,
  marketingConsent: true, marketingConsentAt: true, marketingPolicyVersion: true, marketingConsentWithdrawnAt: true,
  notificationStatus: true, notificationAttempts: true, notificationNextAt: true, notificationLastError: true, notifiedAt: true,
  createdAt: true,
  product: { select: { name: true } },
  service: { select: { name: true } },
} as const;

export async function listLeads(prisma: PrismaClient, filters: LeadFilters) {
  const marketing =
    filters.marketing === 'yes'
      ? { marketingConsent: true, marketingConsentWithdrawnAt: null }
      : filters.marketing === 'no'
        ? { marketingConsent: false }
        : filters.marketing === 'withdrawn'
          ? { marketingConsent: true, marketingConsentWithdrawnAt: { not: null } }
          : {};
  return prisma.lead.findMany({
    where: {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.notification ? { notificationStatus: filters.notification } : {}),
      ...(filters.from || filters.to ? { createdAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lt: filters.to } : {}) } } : {}),
      ...(filters.productSlug ? { product: { slug: filters.productSlug } } : {}),
      ...(filters.serviceSlug ? { service: { slug: filters.serviceSlug } } : {}),
      ...marketing,
    },
    select: leadSelect,
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(filters.limit, 1), 200),
  });
}

export type LeadRow = Awaited<ReturnType<typeof listLeads>>[number];

/** Acepta el id completo o un prefijo de al menos 8 caracteres que sea único. */
export async function findLead(prisma: PrismaClient, idOrPrefix: string): Promise<LeadRow> {
  const value = idOrPrefix.trim().toLowerCase();
  if (!/^[0-9a-f-]{8,36}$/.test(value)) throw new LeadsError('El id debe tener al menos 8 caracteres hexadecimales.');
  const rows = await prisma.lead.findMany({ where: { id: { startsWith: value } }, select: leadSelect, take: 2 });
  if (rows.length === 0) throw new LeadsError(`No hay ninguna cotización con el id ${value}.`);
  if (rows.length > 1) throw new LeadsError(`El prefijo ${value} corresponde a varias cotizaciones: escribe más caracteres.`);
  return rows[0]!;
}

/** Marca como contactada una cotización PENDING. Devuelve false si ya no estaba pendiente. */
export async function markContacted(prisma: PrismaClient, id: string, now: Date = new Date()): Promise<boolean> {
  const { count } = await prisma.lead.updateMany({
    where: { id, status: 'PENDING' },
    data: { status: 'CONTACTED', contactedAt: now },
  });
  return count === 1;
}

/** Cotizaciones de ese teléfono con consentimiento comercial vigente (sin retiro). */
export async function countActiveMarketing(prisma: PrismaClient, phoneInput: string): Promise<{ phone: string; count: number }> {
  const phone = normalizeColombianPhone(phoneInput);
  if (!phone) throw new LeadsError('El teléfono no es válido (celular de 10 dígitos que empieza por 3, o fijo 60 + 8 dígitos).');
  const count = await prisma.lead.count({ where: { phone, marketingConsent: true, marketingConsentWithdrawnAt: null } });
  return { phone, count };
}

/**
 * Registra el retiro del consentimiento comercial de un teléfono: guarda la fecha del retiro en todas
 * sus cotizaciones con consentimiento vigente. No borra la cotización ni toca la autorización de datos.
 */
export async function withdrawMarketing(prisma: PrismaClient, phoneInput: string, now: Date = new Date()): Promise<number> {
  const { phone } = await countActiveMarketing(prisma, phoneInput);
  const { count } = await prisma.lead.updateMany({
    where: { phone, marketingConsent: true, marketingConsentWithdrawnAt: null },
    data: { marketingConsentWithdrawnAt: now },
  });
  return count;
}

const dateTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bogota' });
const fmt = (date: Date | null) => (date ? dateTime.format(date) : '—');

function marketingLabel(lead: LeadRow): string {
  if (!lead.marketingConsent) return 'no';
  return lead.marketingConsentWithdrawnAt ? `RETIRADO el ${fmt(lead.marketingConsentWithdrawnAt)}` : 'sí (vigente)';
}

const target = (lead: LeadRow) => lead.product?.name ?? lead.service?.name ?? '—';

export function formatRow(lead: LeadRow): string {
  return `${lead.id.slice(0, 8)}  ${fmt(lead.createdAt)}  ${lead.status.padEnd(9)} aviso:${lead.notificationStatus.padEnd(7)} ${lead.name} · ${lead.phone} · ${target(lead)}`;
}

export function formatDetail(lead: LeadRow): string[] {
  return [
    `Id: ${lead.id}`,
    `Recibida: ${fmt(lead.createdAt)}`,
    `Estado: ${lead.status}${lead.contactedAt ? ` (contactada el ${fmt(lead.contactedAt)})` : ''}`,
    `Nombre: ${lead.name}`,
    `Teléfono: ${lead.phone}`,
    `Correo: ${lead.email ?? '—'}`,
    `Producto o servicio: ${target(lead)}`,
    `Vehículo: ${[lead.vehicleBrand, lead.vehicleModel].filter(Boolean).join(' ') || '—'}`,
    `Mensaje: ${lead.message.replace(/\n/g, '\n  ')}`,
    `Autorización de datos: ${fmt(lead.consentAt)} (política ${lead.policyVersion})`,
    `Información comercial: ${marketingLabel(lead)}${lead.marketingConsentAt ? ` — aceptada el ${fmt(lead.marketingConsentAt)}, política ${lead.marketingPolicyVersion}` : ''}`,
    `Aviso por correo: ${lead.notificationStatus}, intentos ${lead.notificationAttempts}${lead.notifiedAt ? `, enviado el ${fmt(lead.notifiedAt)}` : ''}${lead.notificationLastError ? `, último error ${lead.notificationLastError}` : ''}`,
  ];
}
