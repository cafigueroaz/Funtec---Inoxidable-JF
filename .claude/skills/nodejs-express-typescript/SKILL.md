---
name: nodejs-express-typescript
description: Arquitectura y convenciones del backend de FUNTEC (Node 24, Express 5, TypeScript, Zod, OpenAPI), el worker de notificaciones, los scripts locales de catálogo y cotizaciones, y la revisión del diseño de la API REST. Úsala al crear o cambiar módulos, rutas, middlewares, validaciones, el worker, los scripts o la documentación de la API.
---

# Backend FUNTEC — Express 5 + TypeScript

> **Estado:** v3.4 (8 de diciembre de 2026, fase 4, paso 4c), aprobada por Cristian. v3.1 la aprobó Cristian el 6 de diciembre de 2026; los cambios posteriores vienen de las decisiones que aprobó para la fase 4 (OpenAPI en `src/docs/`, teléfonos, valores del worker, opción C del tiempo de llenado, Brevo y Cloudinary por `fetch`). **Ya existe todo lo de la v1:** la API de lectura, `POST /leads`, el manejo de errores, la documentación (`src/docs/`), el worker (`src/worker.ts` y `src/worker/`), `src/lib/mailer.ts` y los scripts locales (`scripts/`).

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
- `src/app.ts` arma la app sin `listen` (la usan las pruebas). `src/server.ts` solo arranca la API. `src/worker.ts` solo arranca el worker.
- Configuración en `src/config/` *(propuesto: `env.ts`)*: lee `process.env`, valida con Zod y exporta un objeto tipado. Si algo falta, el proceso no arranca. Con `NODE_ENV=production` no acepta Swagger activo.

## Monolito modular (estructura del plan v4)
```
backend/src/modules/<modulo>/
  <modulo>.routes.ts      rutas + middleware validate
  <modulo>.controller.ts  recibe req/res, llama al service, responde
  <modulo>.service.ts     lógica y acceso a datos con Prisma
  <modulo>.schemas.ts     esquemas Zod (entrada y salida); no conocen OpenAPI
```
- Módulos de la v1: **products, categories, services, gallery, leads y health**.
- **No hay módulos auth ni users.** La administración visual queda para una fase futura.
- Funciones exportadas, no clases. Crea un archivo solo si de verdad se necesita.
- Los routers y los services reciben el cliente de Prisma como parámetro (`productsRouter(prisma)`), no lo importan: así las pruebas usan el mismo código con su propia conexión.
- Lo compartido va en `src/lib/` (prisma, http-error, pagination, slug, text, phone, lead-hash y `mailer.ts`) y `src/middlewares/`. La documentación OpenAPI va aparte, en `src/docs/`.
- `backend/scripts/` guarda las herramientas locales. **Nunca se importan desde `src/`** (regla `no-restricted-imports` del lint) y el build de producción las excluye *(propuesto: un `tsconfig.build.json` que solo incluya `src/`)*.

## Express 5
- **`req.query` es un getter de solo lectura.** El middleware `validate` guarda lo validado en `res.locals` *(propuesto: `res.locals.validated` con `body`, `query` y `params`)* y el controller lo lee de ahí. Nunca reasignes `req.query` ni uses `req.body` o `req.params` sin validar.
- **Promesas rechazadas:** Express 5 pasa al manejador de errores los rechazos de los handlers `async`. No uses envoltorios tipo `asyncHandler` ni `express-async-errors`.
- Sintaxis de rutas de Express 5: comodines con nombre (`/*splat`) y opcionales con llaves (`{/:param}`). No copies patrones de Express 4.
- `express.json({ limit })` solo en las rutas que reciben cuerpo (hoy, `POST /leads`, con `20kb`).
- **Consultas de `Lead`: siempre con `select` explícito.** El usuario de la API solo puede leer 19 de sus columnas (no `consentAt`, `policyVersion`, `status`…): un `findFirst` sin `select` pide todas y PostgreSQL lo rechaza. Con `satisfies Prisma.<Modelo>Select` el `select` queda tipado sin perder sus campos.
- Las lecturas del catálogo filtran en la consulta (producto publicado **y** categoría publicada) y las salidas se pasan por su esquema Zod estricto antes de responder.

## Errores
- `HttpError(status, code, message, details?)` en `src/lib/`. Los services lanzan `HttpError`; los controllers no atrapan errores.
- Un solo `errorHandler` al final:
  - Zod → 400 `VALIDATION_ERROR`, con `details` que lista solo los campos inválidos.
  - Errores de `express.json` (`entity.parse.failed`, `entity.too.large`, charset…) → **400** con `INVALID_JSON`, `PAYLOAD_TOO_LARGE` o `INVALID_BODY`, y un mensaje propio: la v1 solo usa 200, 201, 400, 403, 404, 429 y 500, así que no existen 413 ni 415.
  - Prisma: `P2002` y `P2003` → 409; `P2025` → 404. Se reconocen por `err.name === 'PrismaClientKnownRequestError'` (sin importar el cliente generado) y nunca se devuelve el mensaje de la base.
  - Lo desconocido → 500 `INTERNAL_ERROR` con un mensaje genérico.
- Lo que nunca sale al cliente está en web-security-review (sección "Errores y logs"). El detalle técnico va solo al log.

## Validación y esquemas compartidos
- Cada módulo tiene sus esquemas Zod en `<modulo>.schemas.ts`. **Son la única fuente** para:
  - Validar entradas en la API.
  - Generar la documentación OpenAPI (`src/docs/` los usa tal cual; no se copian).
  - Validar los archivos que lee `scripts/load-catalog.ts`.
- Esquemas de entrada **estrictos**: los campos desconocidos se rechazan.
- La normalización (recortar espacios, quitar caracteres de control, teléfono con +57) va en el esquema, con los criterios de web-security-review.
- **Teléfono** (`src/lib/phone.ts`, aprobado): celular de 10 dígitos que empieza por 3, o fijo `60` + 8 dígitos (todas las ciudades). Acepta espacios, guiones y prefijo `+57` o `57`; se guarda como `+57…`. No acepta otros países.
- **Texto** (`src/lib/text.ts`): `cleanLine` (una línea) y `cleanMultiline` (el mensaje) quitan controles y caracteres invisibles y normalizan a NFC; en campos opcionales, vacío cuenta como ausente. Antes de limpiar se limita el largo bruto (4 veces el máximo) para no procesar textos enormes. Para caracteres invisibles en un código fuente, escribe siempre la secuencia `\uXXXX` visible: un carácter invisible literal pasa desapercibido y hace fallar el lint.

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

## OpenAPI (decidido: `src/docs/`, solo desarrollo)
- Todo vive en `src/docs/`: `openapi.ts` arma el documento OpenAPI 3.1 con `@asteasolutions/zod-to-openapi` v9 (compatible con Zod 4), usando **los mismos esquemas** de los módulos; `index.ts` entrega el router (Swagger UI en `/api/v1/docs/` y el JSON en `/api/v1/docs/openapi.json`, con su propia CSP sin scripts en línea).
- Los `*.schemas.ts` **no** llaman a `.openapi()` ni registran nada: `.openapi()` solo existe en los esquemas creados después de `extendZodWithOpenApi`, y los módulos se cargan antes. Por eso los esquemas salen en línea (sin `components/schemas`). No nombres esquemas con `z.globalRegistry`: filtra un campo `id` al documento y tampoco crea referencias.
- `@asteasolutions/zod-to-openapi`, `swagger-ui-express` y `@types/swagger-ui-express` son **devDependencies** (versión exacta).
- **Producción nunca la carga** (tres capas):
  1. `server.ts` la carga con `await import('./docs/index.js')` solo si `config.swaggerEnabled && config.nodeEnv !== 'production'`. Ningún otro archivo de `src/` la importa.
  2. La configuración no arranca con `NODE_ENV=production` y `SWAGGER_ENABLED=true`, y `createApp` lanza un error si recibe `docsHandler` en producción.
  3. `dist/` sí incluye `docs/` (el compilador sigue el `import()`), pero nunca se ejecuta, y en una instalación de producción (`npm ci --omit=dev`) sus librerías no existen.
- Pruebas (`backend/test/docs/`): arrancan `src/server.ts` como proceso aparte con un gancho (`test/fixtures/block-docs-*.mjs`) que hace fallar cualquier carga de las dos librerías, más un control negativo (en desarrollo con Swagger activo y el bloqueo puesto, el servidor no arranca) y uno positivo (sin bloqueo, sí sirve). Además hay una prueba estática de imports y otra de que las librerías están solo en `devDependencies`. Si cambias `server.ts` o `app.ts`, corre `npm run test:integration`.
- Si agregas un endpoint (con aprobación), registra su ruta en `openapi.ts`; una prueba exige que el documento tenga exactamente los endpoints aprobados y que el cuerpo de `/leads` coincida con `LeadInputSchema`.

## Flujo de `POST /leads`
1. Middlewares en este orden: `Cache-Control: no-store`, rate limit (15 por hora por IP, `LEADS_RATE_LIMIT`), revisión de `Origin` (403 `FORBIDDEN_ORIGIN` si viene y no está en la lista; sin `Origin` pasa), `express.json({ limit: '20kb' })`, `validate`. El `no-store` va también en los errores.
2. Honeypot (`confirmContact`) con contenido: responde 201 sin tocar la base.
3. Comprueba la autorización obligatoria (`acceptedPolicy` y `policyVersion` contra `PRIVACY_POLICY_VERSION` del servidor; si no coincide, 400 `POLICY_VERSION_MISMATCH`). El consentimiento comercial se lee aparte y nunca bloquea el envío.
4. En una transacción interactiva (`createLead`): `pg_advisory_xact_lock(hashtextextended(huella, 0))` (con `::text` para que `$queryRaw` no falle con la columna `void`), búsqueda en la ventana de 30 minutos (`DEDUPE_WINDOW_MS`) e inserción con la notificación pendiente y los dos consentimientos guardados por separado. La huella es SHA-256 de teléfono + producto o servicio + mensaje normalizado + casilla comercial. Opciones `{ maxWait: 5000, timeout: 10000 }`.
5. Responde **201** `{ data: { status: 'received' } }` cuando la transacción se confirma: igual para nuevo, duplicado y honeypot, sin id.
6. **La API no envía correos** ni lanza tareas en segundo plano después de responder. Si el proceso se cae, el lead ya está guardado y pendiente.
7. Los logs y los errores nunca llevan nombre, teléfono, correo ni mensaje. El 429 se registra con la ruta (sin query) y sin IP.

## Worker de notificaciones (`src/worker.ts` y `src/worker/`)
- Proceso **separado** de la API (`node dist/worker.js`), con el mismo usuario de base que la API (`funtec_app`). No abre ningún puerto.
- Estructura: `src/worker.ts` (arranque y señales), `src/worker/loop.ts` (el bucle), `src/worker/notifications.ts` (reclamo, envío y reintentos), `src/worker/email.ts` (plantilla del aviso) y `src/config/worker-env.ts` (`loadWorkerConfig`, **aparte** de la configuración de la API: el worker no usa CORS, puerto ni política de datos).
- **PostgreSQL como cola**, sin dependencia de cola: el volumen esperado es de pocas cotizaciones al día y la base ya existe. Una cola externa solo se propone si ese volumen cambia.
- Cada ciclo (valores aprobados, configurables por variable de entorno y validados al arrancar):
  1. **Cierra los avisos agotados** (`failExhaustedLocks`): los que quedaron en `SENDING` con el bloqueo vencido y 5 intentos pasan a `FAILED`. Va antes del reclamo (ver postgresql-prisma).
  2. **Reclama trabajos de forma atómica** (`claimLeads`) con la sentencia de postgresql-prisma ("Reclamo de notificaciones"). Dos workers nunca toman el mismo lead.
  3. Envía cada correo mediante `src/lib/mailer.ts`, con timeout (10 s por envío).
  4. **Éxito:** marca la notificación como enviada y guarda la hora. Solo quien tiene el reclamo vigente (mismo número de intento) puede cerrarlo.
  5. **Fallo:** guarda un código de error corto, devuelve el lead a pendiente y programa el siguiente intento con **backoff** (1, 5, 15 y 60 minutos tras los fallos 1 a 4).
  6. **Al quinto intento fallido:** estado `FAILED`, definitivo. No hay más reintentos automáticos: se registra como error en el log y se ve en `scripts/leads.ts`.
- Valores por defecto, en variables opcionales: ciclo de 30 s (`WORKER_INTERVAL_SECONDS`), bloqueo de 5 min (`WORKER_LOCK_MINUTES`), lote de 10 (`WORKER_BATCH_SIZE`), esperas `1,5,15,60` (`WORKER_BACKOFF_MINUTES`) y envío de 10 s (`MAIL_SEND_TIMEOUT_SECONDS`). La configuración **no arranca** si el bloqueo no cubre el peor caso de un lote (lote x tiempo de envío), o cualquier otro valor está fuera de rango.
- Si el ciclo reclamó un lote completo, hay trabajo acumulado y el siguiente empieza sin esperar. Los ciclos nunca se solapan (espera encadenada, no `setInterval`). Una caída de la base se registra y el bucle sigue.
- **Recuperación:** si el worker se cae a mitad de un envío, el bloqueo del lead vence y se vuelve a reclamar.
- **Entrega "al menos una vez".** Brevo, revisado en su documentación oficial el 8 de diciembre de 2026, **no documenta idempotencia** (ni cabecera ni campo que evite duplicados), así que no se inventa una. En el caso raro de que el worker caiga justo después de enviar, puede llegar un aviso repetido; cada correo lleva la **referencia** (id de la cotización) para reconocerlo. Se prefiere un repetido a un aviso perdido.
- Al recibir `SIGTERM` o `SIGINT`, termina el lote en curso y sale (con un tope de lote x tiempo de envío; lo que quede reclamado vence solo y se recupera).
- Registra en el log cada reclamo, éxito, fallo e intento (`event`, `leadId`, `attempt`, `code`), sin datos personales. Del error de un envío se guarda solo el código corto de `MailerError`: ni el mensaje del proveedor ni el de red.
- **`src/lib/mailer.ts`:** interfaz mínima `send({ subject, html })`; hoy, Brevo (`POST https://api.brevo.com/v3/smtp/email`, cabecera `api-key`, éxito 2xx). Remitente y destinatario fijos, salen de la configuración. Solo `htmlContent` (la documentación pide elegir un tipo de cuerpo). Asunto de una sola línea y con largo limitado. Sin SDK, con `redirect: 'error'` (la clave viaja en una cabecera). Códigos de fallo: `BREVO_HTTP_<estado>[_<código>]`, `BREVO_TIMEOUT` y `BREVO_NETWORK`. El `endpoint` es una opción de la fábrica solo para pruebas (servidor falso local), no una variable de entorno.
- **Plantilla (`email.ts`):** escapa todo lo que escribió el cliente (HTML) y el asunto no lleva nada suyo (solo el nombre del producto o servicio del catálogo).
- El aviso va a `MAIL_TO` (`ventas@inoxidablejf.com`, que ya recibe con Cloudflare Email Routing). **Enviar** es otra configuración: el proveedor es Brevo y **todavía no hay cuenta**, ni remitente verificado (SPF, DKIM y DMARC en Cloudflare). Sin `BREVO_API_KEY` el worker arranca, avisa una vez en el log, **no reclama nada** y los leads quedan pendientes, sin perderse. Con la clave, `MAIL_SENDER_EMAIL` y `MAIL_TO` son obligatorios.
- **Un aviso que falla por un problema de configuración** (clave inválida, remitente sin verificar) gasta sus 5 intentos en unos 81 minutos y queda `FAILED`. No se pierde, porque sigue en la base, pero reponerlo necesita una función aprobada en `scripts/leads.ts` o un `UPDATE` manual con la conexión de administración.
- **Hosting:** necesita un proceso siempre encendido junto a la API. Nada de esto funciona en funciones serverless.

## Carga del catálogo (`scripts/load-catalog.ts`)
Herramienta **local**, solo desde el PC del propietario, con la conexión de administración y las credenciales de Cloudinary en `backend/.env.admin` (`ADMIN_DATABASE_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`). Uso: `npm run catalog:load -- [--dry-run] [--dir <carpeta>] [--images-dir <carpeta>]`.

- **Estructura:** `scripts/load-catalog.ts` es solo el arranque; la lógica está en `scripts/lib/` (`catalog-schemas`, `catalog-load`, `catalog-plan`, `catalog-apply`, `cloudinary`, `manifest`, `image-info`, `confirm`, `admin-env`, `load-catalog-run`). Pueden importar de `src/` (esquemas, `slug`, `text`, `prisma`); `src/` nunca importa de `scripts/`.
- **Datos:** cuatro listas JSON en `backend/data/catalog/` (`categories.json`, `services.json`, `products.json`, `gallery.json`). Esa carpeta **no se sube a git**; el molde ficticio está en `backend/data/catalog.example/` (con su `LEEME.md` y fotos de ejemplo). Las fotos originales van en una carpeta local fuera del repo (`CATALOG_IMAGES_DIR` o `--images-dir`). Una imagen de producto es `{ file, alt }` y su orden en la lista es su orden en la web. Una foto de galería es `file` (nueva) o `publicId` con `width` y `height` (ya subida, por ejemplo para archivarla).

Flujo:
1. **Lee y valida todo antes de tocar nada**, con esquemas Zod estrictos (límites de la base, campos desconocidos rechazados). Junta todos los problemas en una pasada. **Un archivo ausente, vacío, mal formado o incompleto, o un catálogo con las cuatro listas vacías, detiene el script sin cambiar nada.**
   - Referencias entre archivos (categoría de cada producto, producto de cada foto), slugs únicos, materiales declarados (al menos uno).
   - Un producto `PUBLISHED` necesita su categoría `PUBLISHED` y al menos una imagen.
   - **Regla de marca:** se rechaza escribir el grado del acero (por ejemplo "acero inoxidable" seguido de un número, "AISI", "18/8").
   - Imágenes: existen dentro de la carpeta de fotos (una ruta que se sale de ella se rechaza), son JPG, PNG o WebP de hasta 10 MB y 12 000 px por lado. Formato y medidas se leen del propio archivo (`image-info.ts`, sin librerías).
2. **Calcula el plan** contra la base (función pura `buildPlan`): qué se crea, qué cambia (con los campos), qué imágenes se suben y cuáles dejan de usarse. Con `--dry-run` termina aquí.
3. **Que algo falte en el archivo nunca lo archiva.** Lo que está en la base, no está en el archivo y no está `ARCHIVED` se lista como "faltante" y el script se detiene sin cambiar nada. Para retirarlo se agrega al archivo con `"status": "ARCHIVED"`.
4. **Confirmación escrita antes de escribir.** Base local: `s`. Cualquier otra base se trata como **producción**: hay que escribir `PRODUCCION`, y la pregunta recuerda la copia de seguridad (`pg_dump`). Sin terminal interactiva no escribe.
5. **Sube a Cloudinary solo las imágenes que la base todavía no tiene**, con `public_id` determinista (`funtec/<slug>/<hash>` para productos y `funtec/gallery/<hash>` para la galería, con el SHA-256 del contenido) y `overwrite=false`. Volver a correr el script no duplica imágenes. Si las medidas que devuelve Cloudinary no coinciden con las del archivo, no se escribe nada.
6. **Escribe en PostgreSQL en una sola transacción** (upsert por slug: categorías, servicios, productos con sus imágenes y galería). Las imágenes de un producto son exactamente las del archivo.
7. **Cloudinary y PostgreSQL no comparten transacción.** Si una subida o la escritura en la base fallan, se borran de Cloudinary las imágenes que esa corrida intentó subir. Si esa limpieza también falla, quedan en el **manifiesto** (`cloudinary-pendientes.json`) y `--cleanup` las borra.
8. **Las imágenes que dejan de usarse no se borran** en ese momento (la web publicada todavía las muestra): se anotan en el manifiesto como `unused` y `--cleanup-unused` las borra **después de desplegar el frontend nuevo** (nunca borra una que la base vuelva a usar).
9. **El manifiesto vive fuera del repositorio** (por defecto `~/.funtec-web`, o `CATALOG_STATE_DIR`); el script se niega si quedaría dentro.
10. Si el destino es producción, al terminar recuerda recompilar y desplegar el frontend (technical-seo, "Prerender").

**Cloudinary** se usa por su API REST con `fetch`, sin SDK (misma decisión que Brevo): carga con firma SHA-1 (verificada contra los ejemplos de su documentación), `overwrite=false`, sin seguir redirecciones. Documentación revisada el 8 de diciembre de 2026. Lo que **no** documenta (el campo `existing` de la respuesta y el cuerpo de "no encontrado" al borrar) no se usa. **No se ha probado contra Cloudinary real:** antes de cargar el catálogo de verdad conviene una subida de prueba con una cuenta de pruebas.

## Cotizaciones (`scripts/leads.ts`)
- Herramienta **local** del propietario, con la conexión de administración, **distinta** de la de la API. Uso: `npm run leads -- <comando>`. La lógica está en `scripts/lib/leads-core.ts` y `leads-run.ts`.
- **Comandos (los únicos):**
  - `list`: **consultar y filtrar** por `--status`, `--notification`, `--from` y `--to` (fechas en hora de Colombia, `--to` incluido), `--product`, `--service`, `--marketing yes|no|withdrawn` y `--limit` (20 por defecto, máximo 200).
  - `show <id>`: el detalle, con los dos consentimientos. Acepta el id completo o un prefijo único de 8 o más caracteres.
  - `contact <id>`: **marcar como contactada** (solo una `PENDING`; guarda `contactedAt`).
  - `withdraw-marketing <teléfono>`: **registrar el retiro del consentimiento comercial**. Guarda la fecha del retiro en las cotizaciones de ese teléfono con consentimiento vigente y no cambia nada más. *Decidida por Claude el 23 de noviembre por delegación de Cristian*: la ley obliga a atender el retiro, y hacerlo a mano con SQL se presta a errores y no deja un registro uniforme.
- Las dos escrituras piden confirmación (`s` en local; `PRODUCCION` en cualquier otra base). Consultar no pregunta.
- **No cierra, no borra ni modifica cotizaciones de ninguna otra forma.** No existen comandos para eso, y una prueba lo comprueba. Cualquier función nueva necesita autorización expresa. Marcar un "reclamo en trámite" (Ley 1581) no entró en la fase 4 (web-security-review, "Pendiente de aprobación"). Tampoco existe todavía una forma de reponer un aviso de correo que quedó `FAILED`: necesitaría aprobación.
- Muestra los datos en la terminal. No exporta a archivos, y nunca dentro del repo.
- No es un endpoint, no se importa desde `src/` y no se despliega en el servidor (el build solo compila `src/`).
- La eliminación por plazo de conservación o por solicitud de un titular **no se implementa** hasta que el propietario defina el plazo y el procedimiento (web-security-review, "Pendiente de aprobación").


## Logs
- `pino` + `pino-http`, con un id por petición. Las reglas de qué no se registra están en web-security-review.

## Scripts de npm
- Existen: `dev`, `dev:worker`, `build`, `start`, `start:local`, `start:worker`, `start:worker:local`, `catalog:load`, `leads`, `typecheck`, `lint`, `test:unit` y `test:integration`; están en CLAUDE.md.

## Decidido el 7 de diciembre de 2026 (fase 4)
1. **Valores del worker (aprobados):** ciclo de 30 segundos, bloqueo de 5 minutos, lote de 10 y esperas de 1, 5, 15 y 60 minutos (5 intentos; el quinto fallido queda en `FAILED`).
2. **Proveedor de correo (aprobado):** Brevo, llamado con `fetch` desde `src/lib/mailer.ts`, sin SDK. Su documentación oficial se revisó el 8 de diciembre antes de programarlo (no documenta idempotencia). Sin cuenta, los avisos quedan pendientes sin perderse.
3. **Tiempo mínimo de llenado (aprobado):** opción C. No hay token ni endpoint `form-token`.
4. **"Reclamo en trámite" (Ley 1581):** **no entra** en la fase 4; `scripts/leads.ts` no lo incluye.
5. **Datos de ejemplo:** solo ficticios, en `backend/data/catalog.example/`.
6. **Corrección del reclamo (paso 4b):** la sentencia de la Skill postgresql-prisma pasó a exigir `"notificationAttempts" < 5` y se cierran como `FAILED` los avisos agotados antes de reclamar, porque el CHECK de la base hacía fallar el lote entero (ver postgresql-prisma, "Reclamo de notificaciones").

## Pendiente de aprobación
1. **Compartir los esquemas Zod con el frontend** (opcional; agregaría Zod al frontend). El backend sigue siendo la autoridad.

## Antes de cerrar un módulo
- [ ] Solo endpoints aprobados, con sus contratos de entrada y salida.
- [ ] Zod en todas las entradas y en las salidas; la ruta registrada en `src/docs/openapi.ts`.
- [ ] Ningún import de `scripts/` desde `src/`; `dist/` sin scripts.
- [ ] Pruebas de webapp-testing pasando, `tsc` sin errores, lint limpio.
- [ ] Revisión con la Skill web-security-review.
