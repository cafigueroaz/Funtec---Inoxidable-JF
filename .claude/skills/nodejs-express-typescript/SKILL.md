---
name: nodejs-express-typescript
description: Arquitectura y convenciones del backend de FUNTEC (Node 24, Express 5, TypeScript, Zod, OpenAPI), el worker de notificaciones, los scripts locales de catálogo y cotizaciones, y la revisión del diseño de la API REST. Úsala al crear o cambiar módulos, rutas, middlewares, validaciones, el worker, los scripts o la documentación de la API.
---

# Backend FUNTEC — Express 5 + TypeScript

> **Estado:** v3.1, aprobada por Cristian el 6 de diciembre de 2026. El código de FUNTEC WEB todavía no existe. La estructura base viene del plan aprobado (v4). Lo marcado *(propuesto)* es un nombre, archivo, variable o comando que se confirma al crearlo; no es algo que ya exista.

## De qué se encarga esta Skill
- **Es responsable de:** la estructura del backend, los patrones de Express 5, los contratos de la API (revisión de diseño de API incluida aquí), la validación con Zod, OpenAPI, el flujo de `POST /leads`, el worker de notificaciones y los scripts locales.
- **No se encarga de:**
  - Los valores y criterios de los controles de seguridad (límites, honeypot, consentimiento, CORS, logs) → **web-security-review**. Aquí solo se dice dónde se implementan.
  - El modelo de datos, los permisos y el SQL de duplicados y reclamo de notificaciones → **postgresql-prisma**.
  - El catálogo de pruebas → **webapp-testing**.

## Base
- Node 24.15 o superior (rama 24). Express 5. TypeScript estricto (`strict: true`). Zod 4.
- ESM: `"type": "module"`, `module` y `moduleResolution` en `nodenext`, e imports relativos con extensión `.js`.
- **Versiones exactas** en `package.json` (con `save-exact=true` en `.npmrc` *(propuesto)*) y `package-lock.json` en el repo. Instalación con `npm ci`.
- Desarrollo con `tsx watch`. Producción con `tsc` y luego `node dist/server.js` (API) y `node dist/worker.js` (worker).
- `src/app.ts` arma la app sin `listen` (la usan las pruebas). `src/server.ts` solo arranca la API. `src/worker.ts` *(propuesto)* solo arranca el worker.
- Configuración en `src/config/` *(propuesto: `env.ts`)*: lee `process.env`, valida con Zod y exporta un objeto tipado. Si algo falta, el proceso no arranca. Con `NODE_ENV=production` no acepta Swagger activo.

## Monolito modular (estructura del plan v4)
```
backend/src/modules/<modulo>/
  <modulo>.routes.ts      rutas + middleware validate
  <modulo>.controller.ts  recibe req/res, llama al service, responde
  <modulo>.service.ts     lógica y acceso a datos con Prisma
  <modulo>.schemas.ts     esquemas Zod (entrada y salida) + registro OpenAPI
```
- Módulos de la v1: **products, categories, services, gallery, leads y health**.
- **No hay módulos auth ni users.** La administración visual queda para una fase futura.
- Funciones exportadas, no clases. Crea un archivo solo si de verdad se necesita.
- Lo compartido va en `src/lib/` (prisma, http-error, pagination, openapi y `mailer.ts`, que está en el plan) y `src/middlewares/`.
- `backend/scripts/` guarda las herramientas locales. **Nunca se importan desde `src/`** (regla `no-restricted-imports` del lint) y el build de producción las excluye *(propuesto: un `tsconfig.build.json` que solo incluya `src/`)*.

## Express 5
- **`req.query` es un getter de solo lectura.** El middleware `validate` guarda lo validado en `res.locals` *(propuesto: `res.locals.validated` con `body`, `query` y `params`)* y el controller lo lee de ahí. Nunca reasignes `req.query` ni uses `req.body` o `req.params` sin validar.
- **Promesas rechazadas:** Express 5 pasa al manejador de errores los rechazos de los handlers `async`. No uses envoltorios tipo `asyncHandler` ni `express-async-errors`.
- Sintaxis de rutas de Express 5: comodines con nombre (`/*splat`) y opcionales con llaves (`{/:param}`). No copies patrones de Express 4.
- `express.json({ limit })` solo en las rutas que reciben cuerpo (hoy, `POST /leads`).

## Errores
- `HttpError(status, code, message, details?)` en `src/lib/`. Los services lanzan `HttpError`; los controllers no atrapan errores.
- Un solo `errorHandler` al final:
  - Zod → 400 `VALIDATION_ERROR`, con `details` que lista solo los campos inválidos.
  - Prisma: `P2002` y `P2003` → 409; `P2025` → 404.
  - Lo desconocido → 500 `INTERNAL_ERROR` con un mensaje genérico.
- Lo que nunca sale al cliente está en web-security-review (sección "Errores y logs"). El detalle técnico va solo al log.

## Validación y esquemas compartidos
- Cada módulo tiene sus esquemas Zod en `<modulo>.schemas.ts`. **Son la única fuente** para:
  - Validar entradas en la API.
  - Generar la documentación OpenAPI.
  - Validar los archivos que lee `scripts/load-catalog.ts`.
- Esquemas de entrada **estrictos**: los campos desconocidos se rechazan.
- La normalización (recortar espacios, quitar caracteres de control, teléfono con +57) va en el esquema, con los criterios de web-security-review.

## Diseño de la API (revisión)
- Prefijo `/api/v1`. Recursos en plural y en inglés. JSON en camelCase.
- **Endpoints de la v1 (los únicos aprobados):**

  | Método y ruta | Uso | Respuesta |
  |---|---|---|
  | `GET /products` | Publicados, paginados, `?category=` | 200 `{ data: Product[], meta }` |
  | `GET /products/:slug` | Uno publicado | 200 `{ data: Product }` · 404 |
  | `GET /categories` | Activas | 200 `{ data: Category[] }` |
  | `GET /services` | Activos | 200 `{ data: Service[] }` |
  | `GET /gallery` | Publicada | 200 `{ data: GalleryItem[], meta }` |
  | `POST /leads` | Recibir una cotización | 201 `{ data: { status: "received" } }` · 400 · 403 · 429 |
  | `GET /health` | Comprobación técnica: la API responde | 200 `{ data: { status: "ok" } }` |

- **No hay `PUT`, `PATCH` ni `DELETE`**, ni rutas de login o administración. No agregues endpoints sin aprobación.
- Formato:
  - Correcto: `{ "data": ..., "meta"?: { "page", "limit", "total", "totalPages" } }`.
  - Error: `{ "error": { "code", "message", "details"? } }`.
- Códigos que existen en la v1: 200, 201, 400, 403, 404, 429 y 500.
- **Contrato de salida:** cada respuesta tiene su esquema Zod de salida. Las lecturas públicas usan `select` explícito y nunca incluyen campos internos. Ningún endpoint devuelve datos de cotizaciones.
- La salida de un producto incluye sus `materials`, para que el frontend aplique la regla de materiales de funtec-brand (destacar el inoxidable sin atribuírselo a lo que no lo es).
- **Contrato de `POST /leads`:**
  - Entrada:
    - Contacto y pedido: `name`, `phone`, `email?`, `vehicleBrand?`, `vehicleModel?` (opcionales, nunca obligatorios), `productSlug?` o `serviceSlug?` y `message`.
    - Autorización obligatoria: `acceptedPolicy` (literal `true`) y `policyVersion`.
    - Consentimiento comercial opcional: `acceptsMarketing?` (booleano; si no viene, `false`).
    - El campo honeypot.
  - El servidor pone `consentAt`, la fecha del consentimiento comercial (si es `true`), la huella de duplicados, el estado y las fechas. Nada de eso se acepta del navegador.
  - La misma respuesta 201 para envío nuevo, duplicado u honeypot, sin id del lead.
- Paginación con `?page=1&limit=12` (máximo 50). Orden por `sortOrder` y luego por fecha.
- Lo público solo ve lo publicado o activo. No existe `?status=`.
- **`GET /health`** (aprobado): responde `200` si el proceso de la API atiende. **No consulta la base** (decidido el 23 de noviembre) y no devuelve nada más que el estado. Pasa por el rate limit general.

## OpenAPI
- `@asteasolutions/zod-to-openapi` v9 (compatible con Zod 4): cada `*.schemas.ts` registra sus esquemas y rutas.
- `swagger-ui-express` es dependencia de **desarrollo** y se carga con un `import()` dinámico solo si Swagger está activo y `NODE_ENV` no es `production`. En producción la ruta `/api/v1/docs` no existe.

## Flujo de `POST /leads`
1. Middlewares en este orden: rate limit, revisión de `Origin`, `express.json`, `validate`.
2. Honeypot lleno: responde 201 sin tocar la base.
3. Comprueba la autorización obligatoria (`acceptedPolicy` y `policyVersion` contra la configuración del servidor). El consentimiento comercial se lee aparte y nunca bloquea el envío.
4. En una transacción: la protección contra duplicados de postgresql-prisma e inserción con la notificación pendiente y los dos consentimientos guardados por separado.
5. Responde **201** cuando la transacción se confirma.
6. **La API no envía correos** ni lanza tareas en segundo plano después de responder. Si el proceso se cae, el lead ya está guardado y pendiente.

## Worker de notificaciones (`src/worker.ts`, propuesto)
- Proceso **separado** de la API (`node dist/worker.js`), con el mismo usuario de base que la API.
- **PostgreSQL como cola**, sin dependencia de cola: el volumen esperado es de pocas cotizaciones al día y la base ya existe. Una cola externa solo se propone si ese volumen cambia.
- Cada ciclo (intervalo configurable; *propuesto*: 30 segundos):
  1. **Reclama trabajos de forma atómica** con la sentencia de postgresql-prisma ("Reclamo de notificaciones"). Dos workers nunca toman el mismo lead.
  2. Envía cada correo mediante `src/lib/mailer.ts`, con timeout.
  3. **Éxito:** marca la notificación como enviada y guarda la hora.
  4. **Fallo:** guarda un código de error corto, devuelve el lead a pendiente y programa el siguiente intento con **backoff** *(propuesto: 1, 5, 15 y 60 minutos, configurable)*.
  5. **Al quinto intento fallido:** estado `FAILED`, definitivo. No hay más reintentos automáticos: se registra como error en el log y se ve en `scripts/leads.ts`.
- **Recuperación:** si el worker se cae a mitad de un envío, el bloqueo del lead vence y se vuelve a reclamar.
- La entrega es **"al menos una vez"**: en ese caso raro puede llegar un correo repetido. Si el proveedor acepta una clave de idempotencia, se usa el id del lead.
- Al recibir `SIGTERM`, termina el lote en curso y sale.
- Registra en el log cada reclamo, éxito, fallo e intento, con el id del lead y sin datos personales.
- El aviso va a `ventas@inoxidablejf.com`, que ya recibe con Cloudflare Email Routing. **Enviar** es otra configuración: el proveedor de envío queda detrás de `src/lib/mailer.ts` y **todavía no está configurado** (pendiente; Brevo es el candidato). Sin proveedor, el worker no puede enviar y los leads quedan pendientes, sin perderse.
- **Hosting:** necesita un proceso siempre encendido junto a la API. Nada de esto funciona en funciones serverless.

## Carga del catálogo (`scripts/load-catalog.ts`)
Herramienta **local**, solo desde el PC del propietario, con la conexión de administración y las credenciales de Cloudinary en un archivo de entorno local *(propuesto: `backend/.env.admin`)*.

1. **Lee** los archivos de `backend/data/catalog/` (categorías, productos con sus materiales e imágenes, servicios y galería). Las fotos originales no van en el repo público: el archivo de datos las referencia en una carpeta local *(propuesto: variable `CATALOG_IMAGES_DIR`)*.
2. **Valida todo antes de tocar nada** con los esquemas Zod compartidos:
   - Estructura, longitudes, slugs únicos, referencias entre archivos (cada producto con una categoría existente) y material declarado.
   - Que cada imagen exista y sea JPG, PNG o WebP de tamaño razonable.
   - **Un archivo vacío, incompleto o mal formado detiene el script sin cambiar nada.**
3. **Calcula los cambios** contra la base y los muestra: qué se crea, qué cambia y qué se archiva. Con `--dry-run` *(propuesto)* termina aquí.
4. **Archivar es explícito:** un producto solo se archiva si el archivo lo marca `ARCHIVED`. **Que un producto falte en el archivo nunca lo archiva:** el script lo reporta como "está en la base pero no en el archivo" y se detiene hasta resolverlo. Así un archivo vacío o recortado no puede vaciar el catálogo.
5. **Sube a Cloudinary solo las imágenes nuevas**, con un `public_id` determinista *(propuesto: `funtec/<slug>/<hash del archivo>`)* y sin sobrescribir. Volver a correr el script no duplica imágenes.
6. **Escribe en PostgreSQL en una sola transacción** (upsert por slug).
7. **Cloudinary y PostgreSQL no comparten transacción.** Si la escritura en la base falla:
   - El script borra de Cloudinary las imágenes que subió **en esa misma corrida** (las que no existían antes).
   - Si esa limpieza también falla, escribe un manifiesto local fuera del repo con los `public_id` pendientes de borrar, y un modo de limpieza del mismo script los procesa después *(nombre del archivo y del modo: propuestos)*.
   - Las imágenes que dejan de usarse por un cambio no se borran en ese momento (la web publicada todavía las muestra). Quedan listadas para borrarlas después del nuevo despliegue del frontend.
8. Si el destino es producción, pide escribir una confirmación *(propuesto: `PRODUCCION`)* y recuerda hacer una copia de seguridad antes.
9. Después de cargar en producción, se recompila y se despliega el frontend (technical-seo, "Prerender").

## Cotizaciones (`scripts/leads.ts`)
- Herramienta **local** del propietario, con la conexión de administración, **distinta** de la de la API.
- **Funciones (las únicas):**
  - **Consultar** cotizaciones.
  - **Filtrar** por estado, fechas, producto, estado de la notificación y consentimiento comercial.
  - **Marcar como contactada.**
  - **Registrar el retiro del consentimiento comercial** de un teléfono: guarda la fecha del retiro en todas sus cotizaciones y no cambia nada más. *Decidida por Claude el 23 de noviembre por delegación de Cristian*: la ley obliga a atender el retiro, y hacerlo a mano con SQL se presta a errores y no deja un registro uniforme.
- **No cierra, no borra ni modifica cotizaciones de ninguna otra forma.** Cualquier función nueva necesita autorización expresa. Marcar un "reclamo en trámite" (Ley 1581) todavía no está aprobado (web-security-review, "Pendiente de aprobación").
- Muestra los datos en la terminal. No exporta a archivos salvo que se pida, y nunca dentro del repo.
- No es un endpoint, no se importa desde `src/` y no se despliega en el servidor.
- La eliminación por plazo de conservación o por solicitud de un titular **no se implementa** hasta que el propietario defina el plazo y el procedimiento (web-security-review, "Pendiente de aprobación").

## Logs
- `pino` + `pino-http`, con un id por petición. Las reglas de qué no se registra están en web-security-review.

## Scripts de npm *(propuestos)*
- `dev`, `build`, `start`, `start:worker`, `lint`, `test:unit` y `test:integration`. Los nombres se confirman al crear el `package.json` y se anotan en CLAUDE.md.

## Pendiente de aprobación
1. **Valores del worker:** intervalo del ciclo, duración del bloqueo y tabla de backoff (propuestos arriba).
2. **Proveedor para enviar correos** para `src/lib/mailer.ts` (Brevo es el candidato).
3. **Tiempo mínimo de llenado:** si se aprueba la opción A de web-security-review, se agrega el endpoint `GET /api/v1/leads/form-token` y el token se exige en `POST /leads`. Hasta entonces no existe.
4. **Compartir los esquemas Zod con el frontend** (opcional; agregaría Zod al frontend). El backend sigue siendo la autoridad.

## Antes de cerrar un módulo
- [ ] Solo endpoints aprobados, con sus contratos de entrada y salida.
- [ ] Zod en todas las entradas, en las salidas y en el registro OpenAPI.
- [ ] Ningún import de `scripts/` desde `src/`; `dist/` sin scripts.
- [ ] Pruebas de webapp-testing pasando, `tsc` sin errores, lint limpio.
- [ ] Revisión con la Skill web-security-review.
