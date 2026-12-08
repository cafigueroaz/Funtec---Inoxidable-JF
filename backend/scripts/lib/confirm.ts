import { createInterface } from 'node:readline/promises';

/** Pregunta y devuelve lo que se escribió. Se inyecta en las pruebas. */
export type Ask = (question: string) => Promise<string>;

export const PRODUCTION_WORD = 'PRODUCCION';

export function terminalAsk(): Ask {
  return async (question) => {
    if (!process.stdin.isTTY) {
      // Sin terminal interactiva nadie puede confirmar: nunca se escribe "por defecto".
      throw new Error('Se necesita una terminal interactiva para confirmar.');
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await rl.question(question);
    } finally {
      rl.close();
    }
  };
}

/**
 * Confirmación antes de escribir. En una base local basta "s"; contra cualquier otra base
 * (producción) hay que escribir la palabra PRODUCCION completa.
 */
export async function confirmWrite(ask: Ask, isLocal: boolean, what: string): Promise<boolean> {
  if (isLocal) {
    const answer = (await ask(`${what}\n¿Aplicar en la base LOCAL? (s/N): `)).trim().toLowerCase();
    return answer === 's' || answer === 'si' || answer === 'sí';
  }
  const answer = (
    await ask(
      `${what}\nLa base NO es local: es PRODUCCIÓN. ¿Hiciste antes una copia de seguridad (pg_dump)?\nEscribe ${PRODUCTION_WORD} para continuar: `,
    )
  ).trim();
  return answer === PRODUCTION_WORD;
}
