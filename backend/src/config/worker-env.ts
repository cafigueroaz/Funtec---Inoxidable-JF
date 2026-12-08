import { z } from 'zod';
import { ConfigError } from './env.js';

/** Intentos máximos por aviso. Coincide con el CHECK de la base ("notificationAttempts" BETWEEN 0 AND 5). */
export const MAX_ATTEMPTS = 5;

export type WorkerConfig = {
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  /** Conexión del usuario de la API (funtec_app): el worker no necesita nada más. */
  databaseUrl: string;
  /** Pausa entre ciclos. */
  intervalMs: number;
  /** Cuánto dura el bloqueo de un aviso reclamado; si el worker cae, vence y se reclama de nuevo. */
  lockMs: number;
  /** Avisos que se reclaman por ciclo. */
  batchSize: number;
  /** Espera tras el fallo 1, 2, 3 y 4. El quinto fallo es definitivo (FAILED). */
  backoffMinutes: number[];
  /** Tiempo máximo de cada petición al proveedor de correo. */
  sendTimeoutMs: number;
  /** Sin BREVO_API_KEY no hay proveedor: el worker arranca, no reclama nada y los avisos quedan pendientes. */
  mail: MailConfig | null;
};

export type MailConfig = {
  apiKey: string;
  senderEmail: string;
  senderName: string;
  /** Destinatario del aviso de cada cotización. */
  to: string;
};

// Misma forma que usa Zod para un correo, pero sin aceptar nombres con saltos de línea ni espacios.
const EMAIL = /^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/;
const email = z.string().max(254).regex(EMAIL, 'must be a plain e-mail address (name@domain.com)');

const integerString = (message: string) => z.string().regex(/^\d+$/, message).transform(Number);

const DEFAULT_BACKOFF = '1,5,15,60';

const workerEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z
      .string()
      .min(1, 'is required')
      .refine((value) => {
        try {
          const url = new URL(value);
          return (url.protocol === 'postgresql:' || url.protocol === 'postgres:') && url.hostname !== '';
        } catch {
          return false;
        }
      }, 'must be a PostgreSQL connection URL (postgresql://...)'),
    WORKER_INTERVAL_SECONDS: integerString('must be an integer number of seconds')
      .pipe(z.number().int().min(5).max(3600))
      .default(30),
    WORKER_LOCK_MINUTES: integerString('must be an integer number of minutes')
      .pipe(z.number().int().min(1).max(60))
      .default(5),
    WORKER_BATCH_SIZE: integerString('must be an integer').pipe(z.number().int().min(1).max(50)).default(10),
    WORKER_BACKOFF_MINUTES: z
      .string()
      .default(DEFAULT_BACKOFF)
      .transform((value) => value.split(',').map((part) => part.trim()))
      .pipe(
        z
          .array(z.string().regex(/^\d+$/, 'every value must be an integer number of minutes').transform(Number))
          .length(MAX_ATTEMPTS - 1, `must list exactly ${MAX_ATTEMPTS - 1} waits (one after each failed attempt but the last)`)
          .refine((list) => list.every((minutes) => minutes >= 1 && minutes <= 1440), 'every wait must be between 1 and 1440 minutes'),
      ),
    MAIL_SEND_TIMEOUT_SECONDS: integerString('must be an integer number of seconds')
      .pipe(z.number().int().min(1).max(60))
      .default(10),
    BREVO_API_KEY: z.string().trim().min(1).max(300).optional(),
    MAIL_SENDER_EMAIL: email.optional(),
    MAIL_SENDER_NAME: z
      .string()
      .trim()
      .min(1)
      .max(70, 'must have at most 70 characters')
      // El nombre del remitente es fijo: nunca lleva saltos de línea ni caracteres de control.
      // eslint-disable-next-line no-control-regex
      .regex(/^[^\u0000-\u001F\u007F-\u009F<>"]+$/, 'must not contain control characters, "<", ">" or quotes')
      .default('FUNTEC'),
    MAIL_TO: email.optional(),
  })
  .superRefine((env, ctx) => {
    // El lote se envía uno por uno: el bloqueo debe cubrir el peor caso, o otro worker podría
    // reclamar un aviso que todavía está esperando su turno.
    if (env.WORKER_LOCK_MINUTES * 60 <= env.WORKER_BATCH_SIZE * env.MAIL_SEND_TIMEOUT_SECONDS) {
      ctx.addIssue({
        code: 'custom',
        path: ['WORKER_LOCK_MINUTES'],
        message: 'must be longer than WORKER_BATCH_SIZE x MAIL_SEND_TIMEOUT_SECONDS (the worst case of one batch)',
      });
    }
    if (!env.BREVO_API_KEY) return;
    for (const name of ['MAIL_SENDER_EMAIL', 'MAIL_TO'] as const) {
      if (!env[name]) ctx.addIssue({ code: 'custom', path: [name], message: 'is required when BREVO_API_KEY is set' });
    }
  });

/** Configuración del worker. Aparte de la de la API: el worker no usa CORS, puerto ni política de datos. */
export function loadWorkerConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const result = workerEnvSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `  - ${issue.path.join('.') || '(env)'}: ${issue.message}`);
    throw new ConfigError(`Invalid worker configuration:\n${lines.join('\n')}`);
  }
  const parsed = result.data;
  return {
    nodeEnv: parsed.NODE_ENV,
    logLevel: parsed.LOG_LEVEL,
    databaseUrl: parsed.DATABASE_URL,
    intervalMs: parsed.WORKER_INTERVAL_SECONDS * 1000,
    lockMs: parsed.WORKER_LOCK_MINUTES * 60_000,
    batchSize: parsed.WORKER_BATCH_SIZE,
    backoffMinutes: parsed.WORKER_BACKOFF_MINUTES,
    sendTimeoutMs: parsed.MAIL_SEND_TIMEOUT_SECONDS * 1000,
    mail:
      parsed.BREVO_API_KEY && parsed.MAIL_SENDER_EMAIL && parsed.MAIL_TO
        ? {
            apiKey: parsed.BREVO_API_KEY,
            senderEmail: parsed.MAIL_SENDER_EMAIL,
            senderName: parsed.MAIL_SENDER_NAME,
            to: parsed.MAIL_TO,
          }
        : null,
  };
}
