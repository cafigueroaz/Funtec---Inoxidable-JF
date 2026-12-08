import { z } from 'zod';

export type Config = {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  trustProxy: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  /** Conexión del usuario de la API (funtec_app). Nunca la de administración. */
  databaseUrl: string;
  /** Versión vigente de la política de datos: la misma que muestra /politica-de-datos. */
  privacyPolicyVersion: string;
  /** Swagger solo existe en desarrollo: con NODE_ENV=production la configuración no es válida. */
  swaggerEnabled: boolean;
};

/** Error de configuración: el mensaje nombra la variable, nunca su valor. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function isExactOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'postgresql:' || url.protocol === 'postgres:') && url.hostname !== '';
  } catch {
    return false;
  }
}

const integerString = (message: string) => z.string().regex(/^\d+$/, message);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: integerString('must be an integer between 1 and 65535')
      .transform(Number)
      .pipe(z.number().int().min(1).max(65535))
      .default(3000),
    CORS_ORIGINS: z
      .string()
      .min(1, 'is required')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .pipe(
        z
          .array(
            z.string().refine(isExactOrigin, 'every origin must be exact (for example https://example.com), without "*", path or trailing slash'),
          )
          .min(1, 'is required'),
      ),
    TRUST_PROXY: integerString('must be the number of proxies in front of the API (an integer); "true" is not accepted')
      .transform(Number)
      .pipe(z.number().int().max(10))
      .default(0),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z
      .string()
      .min(1, 'is required')
      .refine(isPostgresUrl, 'must be a PostgreSQL connection URL (postgresql://...)'),
    PRIVACY_POLICY_VERSION: z
      .string()
      .min(1, 'is required')
      .max(40, 'must have at most 40 characters')
      .regex(/^[A-Za-z0-9._-]+$/, 'may only contain letters, digits, ".", "_" and "-"'),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'], 'must be "true" or "false"')
      .default('false')
      .transform((value) => value === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.CORS_ORIGINS.some((origin) => !origin.startsWith('https://'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'in production every origin must use https',
      });
    }
    if (env.NODE_ENV === 'production' && env.SWAGGER_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['SWAGGER_ENABLED'],
        message: 'must be "false" in production (Swagger only exists in development)',
      });
    }
  });

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `  - ${issue.path.join('.') || '(env)'}: ${issue.message}`);
    throw new ConfigError(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const parsed = result.data;
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    corsOrigins: parsed.CORS_ORIGINS,
    trustProxy: parsed.TRUST_PROXY,
    logLevel: parsed.LOG_LEVEL,
    databaseUrl: parsed.DATABASE_URL,
    privacyPolicyVersion: parsed.PRIVACY_POLICY_VERSION,
    swaggerEnabled: parsed.SWAGGER_ENABLED,
  };
}
