import { createHash } from 'node:crypto';
import { normalizeForComparison } from './text.js';

export type DedupeInput = {
  /** Teléfono ya normalizado (+57…). */
  phone: string;
  /** El producto o el servicio al que se refiere la cotización, o ninguno. */
  target: { kind: 'product' | 'service'; id: string } | null;
  message: string;
  /** La respuesta a la casilla comercial entra en la huella: un reenvío que sí la marca no es un duplicado. */
  marketingConsent: boolean;
};

/**
 * Huella de duplicados (SHA-256 en hexadecimal): teléfono + producto o servicio + mensaje normalizado
 * + respuesta a la casilla comercial. La calcula el servidor; el navegador nunca la envía.
 */
export function computeDedupeHash(input: DedupeInput): string {
  const target = input.target ? `${input.target.kind}:${input.target.id}` : 'none';
  const parts = [input.phone, target, normalizeForComparison(input.message), input.marketingConsent ? '1' : '0'];
  return createHash('sha256').update(parts.join('\u0000')).digest('hex');
}
