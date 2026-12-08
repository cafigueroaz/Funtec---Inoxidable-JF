// Gancho de resolución de módulos (solo para pruebas): si alguien intenta cargar las librerías de la
// documentación, el proceso falla con "BLOQUEADO". Sirve para demostrar que producción nunca las carga.
const BLOCKED = ['swagger-ui-express', '@asteasolutions/zod-to-openapi'];

export async function resolve(specifier, context, nextResolve) {
  if (BLOCKED.some((name) => specifier === name || specifier.startsWith(`${name}/`))) {
    throw new Error(`BLOQUEADO: se intentó cargar ${specifier}`);
  }
  return nextResolve(specifier, context);
}
