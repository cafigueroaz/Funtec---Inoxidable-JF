// Herramientas LOCALES del propietario: usan la conexión de ADMINISTRACIÓN (funtec_admin), que nunca
// está en el servidor. Nada de src/ importa este archivo (regla de ESLint) y el build lo excluye.

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

export class AdminEnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdminEnvError';
  }
}

/** ADMIN_DATABASE_URL de backend/.env.admin. El mensaje nombra la variable, nunca su valor. */
export function requireAdminDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env['ADMIN_DATABASE_URL'];
  if (!url) throw new AdminEnvError('Falta ADMIN_DATABASE_URL (backend/.env.admin).');
  try {
    const parsed = new URL(url);
    if ((parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') || !parsed.hostname) throw new Error();
  } catch {
    throw new AdminEnvError('ADMIN_DATABASE_URL no es una URL de PostgreSQL (postgresql://...).');
  }
  return url;
}

/** Local = la base está en este PC. Todo lo demás se trata como producción. */
export function isLocalDatabase(url: string): boolean {
  return LOCAL_HOSTS.includes(new URL(url).hostname);
}

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string };

/** Credenciales de Cloudinary: solo existen en backend/.env.admin, en el PC del propietario. */
export function loadCloudinaryConfig(env: NodeJS.ProcessEnv = process.env): CloudinaryConfig {
  const names = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const;
  const missing = names.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new AdminEnvError(`Faltan variables de Cloudinary en backend/.env.admin: ${missing.join(', ')}.`);
  }
  const cloudName = env['CLOUDINARY_CLOUD_NAME']!;
  if (!/^[A-Za-z0-9_-]+$/.test(cloudName)) throw new AdminEnvError('CLOUDINARY_CLOUD_NAME tiene caracteres no válidos.');
  return { cloudName, apiKey: env['CLOUDINARY_API_KEY']!, apiSecret: env['CLOUDINARY_API_SECRET']! };
}
