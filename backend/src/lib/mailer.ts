import type { MailConfig } from '../config/worker-env.js';
import { cleanLine } from './text.js';

/**
 * Envío de correo detrás de una interfaz mínima. Hoy el proveedor es Brevo, por su API REST con
 * `fetch` (sin SDK, sin dependencias nuevas). Cambiar de proveedor solo toca este archivo.
 *
 * Documentación revisada el 8 de diciembre de 2026: https://developers.brevo.com/reference/sendtransacemail
 * - POST /v3/smtp/email con cabecera `api-key`; éxito = 201 con { messageId }.
 * - Los errores 400 traen { code, message }; los demás códigos de estado no están descritos.
 * - NO documenta idempotencia (ni cabecera ni campo que evite duplicados). Por eso la entrega es
 *   "al menos una vez" y cada aviso lleva el id de la cotización para reconocer un repetido.
 */

export type MailMessage = {
  subject: string;
  /** HTML ya escapado por quien lo arma (src/worker/email.ts). */
  html: string;
};

export type Mailer = {
  /** Resuelve si el proveedor aceptó el correo; si no, lanza MailerError. */
  send(message: MailMessage): Promise<void>;
};

/** `code` es corto y sin datos personales: es lo único que se guarda y se registra de un fallo. */
export class MailerError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'MailerError';
    this.code = code;
  }
}

export const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export type BrevoOptions = {
  /** Solo para pruebas (servidor falso local). En producción se usa siempre BREVO_ENDPOINT. */
  endpoint?: string;
  timeoutMs?: number;
};

const SUBJECT_MAX = 150;

/** Código corto del proveedor (por ejemplo "invalid_parameter"), o nada si no tiene la forma esperada. */
function providerCode(body: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'object' && parsed !== null && 'code' in parsed && typeof parsed.code === 'string') {
      const code = parsed.code
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 40);
      return code || undefined;
    }
  } catch {
    // cuerpo que no es JSON: no se usa
  }
  return undefined;
}

export function createBrevoMailer(config: MailConfig, options: BrevoOptions = {}): Mailer {
  const endpoint = options.endpoint ?? BREVO_ENDPOINT;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return {
    async send(message) {
      const body = JSON.stringify({
        // Remitente y destinatario fijos, salen de la configuración: nada del cliente va aquí.
        sender: { name: config.senderName, email: config.senderEmail },
        to: [{ email: config.to }],
        // El asunto es una cabecera: una sola línea, sin controles, con largo limitado.
        subject: cleanLine(message.subject).slice(0, SUBJECT_MAX),
        htmlContent: message.html,
      });

      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'api-key': config.apiKey, 'content-type': 'application/json', accept: 'application/json' },
          body,
          signal: AbortSignal.timeout(timeoutMs),
          // La clave viaja en una cabecera: nunca se sigue una redirección hacia otro lugar.
          redirect: 'error',
        });
      } catch (error) {
        // Ni el mensaje ni la causa del error de red se guardan: podrían incluir la dirección o la clave.
        const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        throw new MailerError(timedOut ? 'BREVO_TIMEOUT' : 'BREVO_NETWORK');
      }

      if (response.status >= 200 && response.status < 300) {
        await response.body?.cancel();
        return;
      }

      const text = await response.text().catch(() => '');
      const code = providerCode(text);
      throw new MailerError(`BREVO_HTTP_${response.status}${code ? `_${code}` : ''}`);
    },
  };
}
