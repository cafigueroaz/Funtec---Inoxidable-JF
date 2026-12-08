import { z } from 'zod';
import { normalizeColombianPhone } from '../../lib/phone.js';
import { SLUG_PATTERN } from '../../lib/slug.js';
import { cleanLine, cleanMultiline, countLinks } from '../../lib/text.js';

/**
 * Nombre del campo señuelo (honeypot). No se llama email, phone, website ni name, para que el
 * navegador no lo autocomplete; el frontend lo pone oculto (aria-hidden, tabindex="-1" y fuera de
 * pantalla con CSS). Si llega con algo, se responde 201 sin guardar nada.
 */
export const HONEYPOT_FIELD = 'confirmContact';

export const MAX_LINKS_IN_MESSAGE = 2;

const TOO_LONG = 'es demasiado largo';
const EMAIL = z.email();

/** Texto obligatorio de una línea: se limpia y después se mide. */
const requiredLine = (min: number, max: number) =>
  z
    .string({ error: 'es obligatorio' })
    .max(max * 4, TOO_LONG)
    .transform(cleanLine)
    .pipe(
      z
        .string()
        .min(min, min === 1 ? 'es obligatorio' : `debe tener al menos ${min} caracteres`)
        .max(max, `debe tener como máximo ${max} caracteres`),
    );

/** Texto opcional de una línea: vacío cuenta como ausente. `valid` valida el contenido si viene. */
const optionalLine = (max: number, valid?: { test: (value: string) => boolean; message: string }) =>
  z
    .string()
    .max(max * 4, TOO_LONG)
    .transform(cleanLine)
    .pipe(z.string().max(max, `debe tener como máximo ${max} caracteres`))
    .refine((value) => value === '' || !valid || valid.test(value), valid?.message ?? '')
    .transform((value) => (value === '' ? undefined : value))
    .optional();

/**
 * Entrada de POST /leads. Estricta: cualquier campo desconocido (por ejemplo `consentAt`,
 * `createdAt` o `status`) se rechaza. El servidor pone las fechas, la huella y el estado.
 */
export const LeadInputSchema = z
  .strictObject({
    name: requiredLine(2, 100),
    phone: z
      .string({ error: 'es obligatorio' })
      .max(40, TOO_LONG)
      .transform(normalizeColombianPhone)
      .pipe(z.string({ error: 'debe ser un celular (10 dígitos que empiezan por 3) o un fijo (60 + 8 dígitos) de Colombia' })),
    email: optionalLine(254, { test: (value) => EMAIL.safeParse(value).success, message: 'no es un correo válido' }),
    vehicleBrand: optionalLine(60),
    vehicleModel: optionalLine(60),
    productSlug: optionalLine(120, { test: (value) => SLUG_PATTERN.test(value), message: 'no es un slug válido' }),
    serviceSlug: optionalLine(120, { test: (value) => SLUG_PATTERN.test(value), message: 'no es un slug válido' }),
    message: z
      .string({ error: 'es obligatorio' })
      .max(8000, TOO_LONG)
      .transform(cleanMultiline)
      .pipe(
        z
          .string()
          .min(5, 'debe tener al menos 5 caracteres')
          .max(2000, 'debe tener como máximo 2000 caracteres')
          .refine((value) => countLinks(value) <= MAX_LINKS_IN_MESSAGE, `puede incluir como máximo ${MAX_LINKS_IN_MESSAGE} enlaces`),
      ),
    // Autorización obligatoria (A): el literal `true` y la versión vigente de la política.
    acceptedPolicy: z.literal(true, { error: 'debes aceptar el tratamiento de tus datos para recibir la cotización' }),
    policyVersion: z.string({ error: 'es obligatorio' }).min(1, 'es obligatorio').max(40, TOO_LONG),
    // Consentimiento comercial (B): opcional e independiente. Si no viene, vale false.
    acceptsMarketing: z.boolean({ error: 'debe ser verdadero o falso' }).default(false),
    [HONEYPOT_FIELD]: z.string().max(500, TOO_LONG).optional(),
  })
  .refine((lead) => !(lead.productSlug && lead.serviceSlug), {
    path: ['serviceSlug'],
    error: 'una cotización se refiere a un producto o a un servicio, no a los dos',
  });

export type LeadInput = z.output<typeof LeadInputSchema>;

/** Salida de POST /leads: la misma para un envío nuevo, un duplicado o el honeypot. Sin id. */
export const LeadReceivedResponseSchema = z.strictObject({
  data: z.strictObject({ status: z.literal('received') }),
});
