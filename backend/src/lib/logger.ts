import { pino, type DestinationStream, type Logger } from 'pino';

/**
 * Logger JSON. Los cuerpos de las peticiones nunca se registran; `redact` es
 * una segunda barrera por si una cabecera sensible llegara a un log.
 */
export function createLogger(level: string, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          'headers.authorization',
          'headers.cookie',
          // Clave del proveedor de correo: el mailer no registra cabeceras, pero si alguna vez llegara a un log.
          'headers["api-key"]',
          'req.headers["api-key"]',
        ],
        censor: '[redacted]',
      },
    },
    destination,
  );
}
