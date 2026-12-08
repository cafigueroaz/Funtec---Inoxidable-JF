import { runCycle, type WorkerDeps } from './notifications.js';

export type WorkerHandle = {
  /** Termina el ciclo en curso (el lote completo) y no empieza otro. */
  stop(): Promise<void>;
};

/**
 * Bucle del worker: un ciclo, una pausa, otro ciclo. Se encadena con una espera (no con un
 * setInterval) para que dos ciclos nunca se solapen. Si el ciclo reclamó un lote completo, hay
 * trabajo acumulado y el siguiente ciclo empieza sin esperar.
 */
export function startWorker(deps: WorkerDeps & { intervalMs: number }): WorkerHandle {
  const { logger, intervalMs, mailer } = deps;
  let stopping = false;
  let wake: (() => void) | undefined;

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });

  if (!mailer) {
    logger.warn(
      { event: 'worker_without_mailer' },
      'sin proveedor de correo (falta BREVO_API_KEY): no se reclama ningún aviso; las cotizaciones quedan pendientes',
    );
  }

  const loop = (async () => {
    while (!stopping) {
      let backlog = false;
      try {
        const result = await runCycle(deps);
        backlog = result.claimed >= deps.config.batchSize;
        if (result.claimed > 0) logger.info({ event: 'cycle_done', ...result }, 'ciclo terminado');
      } catch (error) {
        // Una caída de la base no debe matar el proceso: se registra y se vuelve a intentar en el siguiente ciclo.
        logger.error({ event: 'cycle_error', errorName: error instanceof Error ? error.name : 'unknown' }, 'error en el ciclo');
      }
      if (!stopping && !backlog) await sleep(intervalMs);
    }
  })();

  return {
    async stop() {
      stopping = true;
      wake?.();
      await loop;
    },
  };
}
