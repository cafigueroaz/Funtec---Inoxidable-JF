export type ErrorDetail = { field: string; message: string };

/** Error esperado de la API. Los services lo lanzan; el errorHandler lo convierte en respuesta. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ErrorDetail[];

  constructor(status: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    if (details) this.details = details;
  }
}
