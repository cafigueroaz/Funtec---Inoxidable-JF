// Documentación OpenAPI de la API. SOLO DESARROLLO: server.ts la carga con import() dinámico si
// SWAGGER_ENABLED=true y NODE_ENV no es production. Ningún otro archivo de src/ la importa, y las
// librerías que usa son dependencias de desarrollo (no existen en una instalación de producción).
//
// Los esquemas son los mismos que validan la API: aquí solo se usan, no se duplican. Quedan en línea
// (sin components/schemas): nombrarlos exigiría .openapi() en los módulos, y eso es solo de desarrollo.
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { CategoryListResponseSchema } from '../modules/categories/categories.schemas.js';
import { GalleryListResponseSchema, GalleryQuerySchema } from '../modules/gallery/gallery.schemas.js';
import { HealthResponseSchema } from '../modules/health/health.schemas.js';
import { HONEYPOT_FIELD, LeadInputSchema, LeadReceivedResponseSchema } from '../modules/leads/leads.schemas.js';
import {
  ProductDetailResponseSchema,
  ProductListQuerySchema,
  ProductListResponseSchema,
  ProductParamsSchema,
} from '../modules/products/products.schemas.js';
import { ServiceListResponseSchema } from '../modules/services/services.schemas.js';

/** Forma de todos los errores de la API (la arma el errorHandler). */
const ErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    details: z.array(z.strictObject({ field: z.string(), message: z.string() })).optional(),
  }),
});

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

  const json = <T extends z.ZodType>(schema: T) => ({ 'application/json': { schema } });
  const error = (description: string) => ({ description, content: json(ErrorResponseSchema) });
  const rateLimited = error('Demasiadas solicitudes (RATE_LIMITED). El formulario ofrece WhatsApp como alternativa.');
  const serverError = error('Error interno (INTERNAL_ERROR), con un mensaje genérico.');

  registry.registerPath({
    method: 'get',
    path: '/health',
    tags: ['Salud'],
    summary: 'La API responde',
    description: 'Solo confirma que el proceso atiende. No consulta la base de datos ni expone versión ni entorno.',
    responses: { 200: { description: 'La API responde', content: json(HealthResponseSchema) }, 429: rateLimited },
  });

  registry.registerPath({
    method: 'get',
    path: '/products',
    tags: ['Catálogo'],
    summary: 'Productos publicados',
    description:
      'Solo productos publicados de categorías publicadas, paginados. `?category=` filtra por el slug de la categoría. Cualquier otro parámetro se rechaza con 400.',
    request: { query: ProductListQuerySchema },
    responses: {
      200: { description: 'Lista paginada', content: json(ProductListResponseSchema) },
      400: error('Parámetros inválidos (VALIDATION_ERROR)'),
      429: rateLimited,
      500: serverError,
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/products/{slug}',
    tags: ['Catálogo'],
    summary: 'Un producto publicado',
    request: { params: ProductParamsSchema },
    responses: {
      200: { description: 'El producto, con su descripción larga', content: json(ProductDetailResponseSchema) },
      400: error('Slug inválido (VALIDATION_ERROR)'),
      404: error('No existe o no está publicado (NOT_FOUND)'),
      429: rateLimited,
      500: serverError,
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/categories',
    tags: ['Catálogo'],
    summary: 'Categorías publicadas',
    description: 'Las categorías son tipos de pieza (bumpers, tanques…), nunca materiales.',
    responses: { 200: { description: 'Lista de categorías', content: json(CategoryListResponseSchema) }, 429: rateLimited, 500: serverError },
  });

  registry.registerPath({
    method: 'get',
    path: '/services',
    tags: ['Catálogo'],
    summary: 'Servicios publicados',
    responses: { 200: { description: 'Lista de servicios', content: json(ServiceListResponseSchema) }, 429: rateLimited, 500: serverError },
  });

  registry.registerPath({
    method: 'get',
    path: '/gallery',
    tags: ['Catálogo'],
    summary: 'Galería publicada',
    description: 'Paginada. `productSlug` solo aparece si el producto relacionado está publicado.',
    request: { query: GalleryQuerySchema },
    responses: {
      200: { description: 'Lista paginada', content: json(GalleryListResponseSchema) },
      400: error('Parámetros inválidos (VALIDATION_ERROR)'),
      429: rateLimited,
      500: serverError,
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/leads',
    tags: ['Cotizaciones'],
    summary: 'Recibir una cotización',
    description: [
      'Es la única ruta que recibe datos. Orden de los controles: límite de 15 por hora por IP, revisión de `Origin`, cuerpo máximo de 20 KB, validación estricta, honeypot, política vigente y duplicados.',
      '',
      '- **Teléfono:** celular de 10 dígitos que empieza por 3, o fijo (60 + 8 dígitos). Acepta espacios, guiones y prefijo +57 o 57; se guarda como +57.',
      '- **Mensaje:** 5 a 2000 caracteres y máximo 2 enlaces. Marca y modelo del vehículo son opcionales.',
      '- **Autorización obligatoria:** `acceptedPolicy: true` y `policyVersion` igual a la versión vigente del servidor.',
      '- **Consentimiento comercial:** `acceptsMarketing` es opcional, independiente y nunca bloquea el envío.',
      `- **\`${HONEYPOT_FIELD}\`:** campo señuelo. Debe ir vacío o ausente; si trae algo se responde 201 sin guardar.`,
      '- Las fechas, el estado y la huella de duplicados los pone el servidor: cualquier campo desconocido se rechaza.',
      '',
      'La respuesta 201 es idéntica para un envío nuevo, un duplicado o el honeypot, y nunca devuelve el id.',
      'Los límites de longitud del esquema son los de la entrada sin limpiar; el servidor limpia el texto antes de medirlo.',
    ].join('\n'),
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: LeadInputSchema,
            // Datos ficticios.
            example: {
              name: 'Persona de ejemplo',
              phone: '300 123 4567',
              email: 'persona@example.com',
              message: 'Quiero cotizar un bumper en acero inoxidable.',
              acceptedPolicy: true,
              policyVersion: 'ejemplo-1',
              acceptsMarketing: false,
            },
          },
        },
      },
    },
    responses: {
      201: { description: 'Recibida', content: json(LeadReceivedResponseSchema) },
      400: error(
        'Datos inválidos: VALIDATION_ERROR, INVALID_JSON, PAYLOAD_TOO_LARGE o POLICY_VERSION_MISMATCH (recargar la página)',
      ),
      403: error('El `Origin` de la petición no está permitido (FORBIDDEN_ORIGIN)'),
      429: rateLimited,
      500: serverError,
    },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'API de FUNTEC',
      version: '1.0.0',
      description:
        'Lectura del catálogo publicado y recepción de cotizaciones. Sin login, sin usuarios y sin rutas de administración. Documentación solo de desarrollo.',
    },
    servers: [{ url: '/api/v1' }],
  });
}
