/**
 * Teléfonos de Colombia (decidido el 7 de diciembre de 2026):
 * - celular: 10 dígitos que empiezan por 3;
 * - fijo: 60 + 8 dígitos (el indicativo de la ciudad va incluido: 601 Bogotá, etc.).
 * Acepta espacios, guiones y el prefijo +57 o 57. Devuelve siempre "+57" y 10 dígitos, o null.
 */
const COLOMBIAN_NUMBER = /^(?:\+?57)?(3\d{9}|60\d{8})$/;

export function normalizeColombianPhone(input: string): string | null {
  const compact = input.replace(/[\s-]/g, '');
  const match = COLOMBIAN_NUMBER.exec(compact);
  return match?.[1] ? `+57${match[1]}` : null;
}
