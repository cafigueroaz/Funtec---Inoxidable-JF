import type { Logger } from 'pino';
import { MAX_ATTEMPTS, type WorkerConfig } from '../config/worker-env.js';
import { MailerError, type Mailer } from '../lib/mailer.js';
import type { PrismaClient } from '../lib/prisma.js';
import { buildLeadEmail, type LeadEmailData } from './email.js';

/**
 * Cola de avisos sobre PostgreSQL (nodejs-express-typescript, "Worker de notificaciones").
 * El worker usa la conexión de la API (funtec_app): solo lee lo necesario del lead y actualiza las
 * columnas de notificación. Nada de lo que se registra aquí lleva datos personales: solo el id del
 * lead, el número de intento y un código corto.
 */

export type WorkerDeps = {
  prisma: PrismaClient;
  logger: Logger;
  config: Pick<WorkerConfig, 'lockMs' | 'batchSize' | 'backoffMinutes'>;
  /** Es null cuando todavía no hay proveedor de correo: no se reclama nada y los avisos esperan. */
  mailer: Mailer | null;
  now?: () => Date;
};

export type Claim = { id: string; attempts: number };

export type CycleResult = { claimed: number; sent: number; retried: number; failed: number };

const EMPTY_CYCLE: CycleResult = { claimed: 0, sent: 0, retried: 0, failed: 0 };

/**
 * Un aviso cuyo bloqueo venció después del último intento no se puede reclamar otra vez: el CHECK de la
 * base solo admite 5 intentos. Se cierra como FAILED (el worker cayó durante el último envío).
 * Esto va ANTES del reclamo, para que una fila así nunca rompa el lote entero.
 */
export async function failExhaustedLocks(prisma: PrismaClient): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "Lead"
    SET "notificationStatus" = 'FAILED',
        "notificationLockedUntil" = NULL,
        "notificationLastError" = 'WORKER_STOPPED_AT_LAST_ATTEMPT',
        "updatedAt" = now()
    WHERE "notificationStatus" = 'SENDING'
      AND "notificationLockedUntil" < now()
      AND "notificationAttempts" >= ${MAX_ATTEMPTS}
    RETURNING id`;
  return rows.map((row) => row.id);
}

/**
 * Reclamo atómico (postgresql-prisma, "Reclamo de notificaciones"): una sola sentencia, y dos workers
 * nunca toman el mismo aviso. Además de la sentencia de la Skill, exige `notificationAttempts < 5`
 * para no pasar del CHECK de la base.
 */
export async function claimLeads(
  prisma: PrismaClient,
  options: { lockMs: number; batchSize: number },
): Promise<Claim[]> {
  const lockSeconds = Math.round(options.lockMs / 1000);
  const rows = await prisma.$queryRaw<{ id: string; attempts: number }[]>`
    UPDATE "Lead"
    SET "notificationStatus" = 'SENDING',
        "notificationLockedUntil" = now() + make_interval(secs => ${lockSeconds}),
        "notificationAttempts" = "notificationAttempts" + 1,
        "updatedAt" = now()
    WHERE id IN (
      SELECT id FROM "Lead"
      WHERE "notificationAttempts" < ${MAX_ATTEMPTS}
        AND (("notificationStatus" = 'PENDING' AND "notificationNextAt" <= now())
          OR ("notificationStatus" = 'SENDING' AND "notificationLockedUntil" < now()))
      ORDER BY "notificationNextAt"
      LIMIT ${options.batchSize}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "notificationAttempts" AS attempts`;
  return rows.map((row) => ({ id: row.id, attempts: Number(row.attempts) }));
}

async function loadLead(prisma: PrismaClient, id: string): Promise<LeadEmailData | null> {
  const lead = await prisma.lead.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      vehicleBrand: true,
      vehicleModel: true,
      message: true,
      marketingConsent: true,
      createdAt: true,
      product: { select: { name: true } },
      service: { select: { name: true } },
    },
  });
  if (!lead) return null;
  const { product, service, ...rest } = lead;
  return {
    ...rest,
    target: product ? { kind: 'product', name: product.name } : service ? { kind: 'service', name: service.name } : null,
  };
}

/** Espera tras el fallo número `attempts` (1, 2, 3 o 4). El quinto fallo ya no programa otro intento. */
export function backoffFor(attempts: number, backoffMinutes: number[]): number | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  return backoffMinutes[attempts - 1] ?? null;
}

async function markSent(deps: WorkerDeps, claim: Claim, now: Date): Promise<boolean> {
  // Solo quien tiene el reclamo vigente (mismo número de intento) puede cerrarlo.
  const { count } = await deps.prisma.lead.updateMany({
    where: { id: claim.id, notificationStatus: 'SENDING', notificationAttempts: claim.attempts },
    data: { notificationStatus: 'SENT', notifiedAt: now, notificationLockedUntil: null, notificationLastError: null },
  });
  return count === 1;
}

async function markFailure(deps: WorkerDeps, claim: Claim, code: string, now: Date): Promise<'retry' | 'failed' | 'lost'> {
  const waitMinutes = backoffFor(claim.attempts, deps.config.backoffMinutes);
  const where = { id: claim.id, notificationStatus: 'SENDING' as const, notificationAttempts: claim.attempts };
  const { count } = await deps.prisma.lead.updateMany({
    where,
    data:
      waitMinutes === null
        ? { notificationStatus: 'FAILED', notificationLockedUntil: null, notificationLastError: code }
        : {
            notificationStatus: 'PENDING',
            notificationLockedUntil: null,
            notificationLastError: code,
            notificationNextAt: new Date(now.getTime() + waitMinutes * 60_000),
          },
  });
  if (count !== 1) return 'lost';
  return waitMinutes === null ? 'failed' : 'retry';
}

/** Solo el código corto de MailerError; de cualquier otro error no se guarda ni el mensaje (podría traer datos). */
function safeErrorCode(error: unknown): string {
  if (error instanceof MailerError) return error.code;
  return 'WORKER_ERROR';
}

async function processClaim(deps: WorkerDeps, mailer: Mailer, claim: Claim): Promise<'sent' | 'retry' | 'failed' | 'lost'> {
  const { logger } = deps;
  const now = deps.now ?? (() => new Date());
  try {
    const lead = await loadLead(deps.prisma, claim.id);
    if (!lead) throw new MailerError('LEAD_NOT_FOUND');
    await mailer.send(buildLeadEmail(lead));
  } catch (error) {
    const code = safeErrorCode(error);
    const outcome = await markFailure(deps, claim, code, now());
    if (outcome === 'failed') {
      logger.error({ event: 'notification_failed', leadId: claim.id, attempt: claim.attempts, code }, 'aviso fallido: sin más intentos');
    } else if (outcome === 'retry') {
      logger.warn(
        { event: 'notification_retry', leadId: claim.id, attempt: claim.attempts, code, waitMinutes: backoffFor(claim.attempts, deps.config.backoffMinutes) },
        'aviso con error: se reintentará',
      );
    } else {
      logger.warn({ event: 'notification_claim_lost', leadId: claim.id, attempt: claim.attempts, code }, 'el reclamo ya no era vigente');
    }
    return outcome;
  }

  // El correo ya salió. Si esta escritura falla, el bloqueo vence y se reclama de nuevo: puede llegar
  // un aviso repetido (entrega "al menos una vez"). Se prefiere eso a perder un aviso.
  const marked = await markSent(deps, claim, now());
  if (!marked) {
    logger.warn({ event: 'notification_claim_lost', leadId: claim.id, attempt: claim.attempts }, 'enviado, pero el reclamo ya no era vigente');
    return 'lost';
  }
  logger.info({ event: 'notification_sent', leadId: claim.id, attempt: claim.attempts }, 'aviso enviado');
  return 'sent';
}

/** Un ciclo: cierra los agotados, reclama un lote y envía cada aviso. Termina siempre todo el lote. */
export async function runCycle(deps: WorkerDeps): Promise<CycleResult> {
  const { mailer, logger } = deps;
  if (!mailer) return { ...EMPTY_CYCLE };

  const exhausted = await failExhaustedLocks(deps.prisma);
  for (const leadId of exhausted) {
    logger.error({ event: 'notification_failed', leadId, code: 'WORKER_STOPPED_AT_LAST_ATTEMPT' }, 'aviso fallido: el worker se detuvo en el último intento');
  }

  const claims = await claimLeads(deps.prisma, deps.config);
  const result: CycleResult = { claimed: claims.length, sent: 0, retried: 0, failed: exhausted.length };
  for (const claim of claims) {
    logger.info({ event: 'notification_claimed', leadId: claim.id, attempt: claim.attempts }, 'aviso reclamado');
    try {
      const outcome = await processClaim(deps, mailer, claim);
      if (outcome === 'sent') result.sent += 1;
      else if (outcome === 'retry') result.retried += 1;
      else if (outcome === 'failed') result.failed += 1;
    } catch (error) {
      // Un fallo de base de datos con un aviso no debe frenar al resto del lote; el bloqueo vencerá solo.
      logger.error(
        { event: 'notification_error', leadId: claim.id, attempt: claim.attempts, errorName: error instanceof Error ? error.name : 'unknown' },
        'error inesperado con un aviso',
      );
    }
  }
  return result;
}
