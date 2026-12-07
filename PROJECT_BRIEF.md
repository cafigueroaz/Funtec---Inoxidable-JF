# PROJECT_BRIEF — FUNTEC WEB

*Fuente de verdad del proyecto. Actualizado: 2026-11-23 (plan técnico v4 + decisiones del 23 de noviembre; alineado con las Skills v3.1). Si algo de este archivo choca con otra instrucción, pregunta antes de seguir.*

> **Este repositorio es público.** Aquí solo van datos que el negocio ya publica. Nunca agregues correos personales, datos de clientes, cotizaciones reales, precios, claves ni datos legales privados.

## 1. Negocio

| Dato | Valor |
|---|---|
| Nombre | **FUNTEC – Inoxidable JF** (siempre FUNTEC, con C) |
| Eslogan | Acero que define la potencia |
| Qué hace | Taller de fabricación a la medida de **lujos y piezas en acero inoxidable** para tractomulas, camiones, volquetas y otros vehículos pesados. **FUNTEC fabrica; no es un almacén que revende** |
| Dirección | **Calle 74 C Sur No. 14A - 62, Barrio Acapulco, Bogotá** (confirmada el 17 y de nuevo el 23 de noviembre de 2026). Código postal y coordenadas: **pendientes** |
| Horario | Lunes a sábado, 8:00 a. m. a 6:00 p. m. |
| WhatsApp | +57 310 648 0288 |
| Correo | ventas@inoxidablejf.com. **Recibe** con Cloudflare Email Routing desde el 17 de noviembre de 2026. **Enviar** desde esta dirección es otra configuración (proveedor de correo) y todavía no está hecha |
| Instagram | @inoxidablejf |
| TikTok | @funtec.acero.inox |
| Facebook | Inoxidablejf (confirmar la URL exacta antes de usarla en `sameAs`) |
| Sitio | https://www.inoxidablejf.com (canonical con www) |

- **Google Maps todavía muestra otra dirección y otro horario.** Cristian los iguala a esta tabla. La web usa siempre los datos de aquí.
- En el código, estos datos salen de un único archivo: `frontend/src/app/core/business-info.ts`. Ningún componente, metadato ni prueba los escribe a mano.

### Productos
Bumpers para tractomulas y camiones (también "mataburros"), cajas de herramientas (también "cajones"), guardabarros (también "guardapolvos"), tanques de combustible, viseras, estribos, persianas, baberos, culatas y piezas a la medida (portaplacas, tapas de batería, yoyos).

### Servicios
Fabricación a la medida en acero inoxidable, soldadura MIG/TIG, reparación de piezas y carrocería general.

### Materiales (decidido el 23 de noviembre de 2026)
- **El fuerte que la web destaca es el acero inoxidable.**
- FUNTEC también trabaja hierro pintado, aluminio y otros materiales. Se pueden registrar en los datos de cada producto, pero **no se promocionan**: no son categorías, filtros, servicios destacados, páginas, títulos, metadatos ni mensajes comerciales.
- Nunca se dice que una pieza es de acero inoxidable si sus datos no lo dicen.

### Clientes
Conductores y propietarios de tractomulas, camiones y volquetas, y empresas de transporte de carga.

### Marcas de vehículos
- **La sección de marcas está aprobada** (23 de noviembre de 2026). **La lista: pendiente** de que Cristian confirme en qué marcas ha trabajado FUNTEC de verdad.
- Lista confirmada: *(vacía)*. Mientras esté vacía, la sección no se muestra y la web no nombra marcas ni modelos (ni en textos, alt, metadatos o páginas).
- Cuando se confirme: solo esas marcas, solo como texto, nunca con logos de fabricantes (salvo autorización escrita del fabricante), y sin páginas por marca hasta una aprobación aparte.

### Nunca
- Escribir el grado del acero (ningún número).
- Inventar certificaciones, años de experiencia, cifras, clientes, testimonios, reseñas, garantías, plazos ni precios.
- Usar fotos que no sean de FUNTEC o con placas visibles.

## 2. Alcance de la v1

- Landing comercial conectada a un backend real. **No es tienda:** sin carrito, pagos, inventario ni precios.
- Rutas públicas: `/`, `/productos/:slug` y `/politica-de-datos`.
- Catálogo, servicios y galería salen de la API (solo lectura).
- **Sin login, sin usuarios, sin panel y sin Swagger en producción.** El catálogo se carga con un script desde el PC de desarrollo. La administración visual queda para una fase futura.
- Formulario de cotización:
  - Campos de contacto y pedido, con **marca y modelo del vehículo opcionales**.
  - **Dos casillas independientes, ninguna premarcada:** la autorización para tratar los datos de la cotización (obligatoria, ligada a la versión vigente de la política) y el consentimiento para recibir información comercial (opcional; si no se marca, la cotización se procesa igual). Cada una se guarda por separado, con su fecha y versión puestas por el servidor.
  - Guarda en PostgreSQL con la notificación pendiente y responde 201. Un **worker** aparte envía el aviso a **ventas@inoxidablejf.com**: la API no envía correos.
  - Si el envío falla, el worker reintenta con espera creciente (propuesto: 1, 5, 15 y 60 minutos) hasta 5 intentos. El lead nunca se pierde.
  - Al enviar, ofrece "Continuar por WhatsApp" con el mensaje ya escrito.
  - En la v1, el correo es la forma principal de enterarse de cada cotización.
- GA4 con los eventos `click_whatsapp` (con el parámetro `ubicacion`), `submit_lead` y `click_call`.

## 3. Stack

- **Frontend:** Angular 22, TypeScript strict, componentes standalone, SCSS, Signals, RxJS solo cuando haga falta, `@lucide/angular` y prerender (SSG).
  - La app se crea con `npx @angular/cli@22 new`. El CLI global del PC es la 21 y no sirve para crearla.
- **Backend:** Node 24.15 o superior (rama 24), Express 5, TypeScript, ESM, REST en `/api/v1`, monolito modular.
- **Datos:** PostgreSQL + **Prisma 7 con versión exacta** (`prisma`, `@prisma/client` y `@prisma/adapter-pg` con la misma versión de la rama 7, sin `^` ni `~`), y `pg`. `prisma@latest` hoy instala una versión candidata de Prisma 8: no usarlo. Todas las dependencias con versión exacta y `package-lock.json` en el repo.
- **Otros:** Zod 4, Helmet, CORS con lista blanca, express-rate-limit, pino, Cloudinary (solo desde el script de carga), `@asteasolutions/zod-to-openapi` v9 y `swagger-ui-express` (solo en desarrollo). El proveedor de correo va detrás de `lib/mailer.ts`.
- **Pruebas:** Vitest, Supertest, `@playwright/test` y Lighthouse.
- **Salen de la v1:** JWT, jose y bcryptjs (no hay login).
- **No usar:** Tailwind, Bootstrap, Angular Material, NgRx, MongoDB ni Mongoose.
- Nada se instala sin aprobar cada fase.

## 4. Entorno de desarrollo (verificado el 17 de noviembre de 2026)

Windows con PowerShell. Node 24.22.1 (fijado a la rama 24 con `winget pin`), npm 11.19.1, Angular CLI 21.0.5 global, Git 2.50.0 y Docker 29.3.1. Falta confirmar que el motor de Docker responde con Docker Desktop abierto (`docker ps -a`).

## 5. Modelo de datos

- **Entidades:** Category, Product, ProductImage, Service, GalleryItem y Lead. **Sin User en la v1.**
- **Estados:** `PublicationStatus` (DRAFT, PUBLISHED, ARCHIVED), `LeadStatus` (PENDING, CONTACTED, CLOSED; en la v1 nada pone CLOSED) y `NotificationStatus` (PENDING, SENDING, SENT, FAILED).
- **Material** del producto (propuesto): STAINLESS_STEEL, PAINTED_IRON, ALUMINUM y OTHER, como lista con al menos uno. Solo el inoxidable se promociona.
- **Relaciones:**
  - Category 1:N Product (Restrict).
  - Product 1:N ProductImage (Cascade).
  - Product 1:N GalleryItem (SetNull).
  - Lead → Product o Service, opcionales (SetNull).
- **Lead:** contacto, `vehicleBrand` y `vehicleModel` opcionales, producto o servicio, mensaje; autorización obligatoria (`consentAt`, `policyVersion`); consentimiento comercial independiente (sí o no, con su fecha, versión y fecha de retiro); huella de duplicados; estado; y los campos de notificación del worker. Nombres exactos en la Skill postgresql-prisma. Sin IP ni datos del navegador.
- **Imágenes:** se guarda el `publicId` de Cloudinary y las medidas, no la URL completa.
- **Sin precios, inventario ni stock** en ninguna tabla. Los productos se archivan, no se borran.
- **Dos usuarios de PostgreSQL:**
  - `funtec_app` (la API y el worker): leer el catálogo, insertar y leer leads, y actualizar solo los campos de notificación y `updatedAt`.
  - Administración (migraciones, `scripts/load-catalog.ts` y `scripts/leads.ts`): solo desde el PC de desarrollo.

## 6. API (`/api/v1`): los únicos endpoints de la v1

| Método | Ruta | Uso |
|---|---|---|
| GET | `/products` | Publicados, paginados, con `?category=` |
| GET | `/products/:slug` | Detalle |
| GET | `/categories` | Lista |
| GET | `/services` | Lista |
| GET | `/gallery` | Lista |
| POST | `/leads` | Recibe cotizaciones |
| GET | `/health` | Comprobación técnica: solo responde `{ "data": { "status": "ok" } }`. No consulta la base ni expone datos internos |

- `GET /health` aprobado el 17 de noviembre; definido sin consulta a la base el 23 de noviembre.
- **Ningún endpoint devuelve datos de cotizaciones.**
- **No hay** `PUT`, `PATCH`, `DELETE`, login ni rutas de administración. No se agregan endpoints sin aprobación.
- Respuesta: `{ "data": ..., "meta"?: { "page", "limit", "total", "totalPages" } }`. Error: `{ "error": { "code", "message", "details"? } }`.
- Paginación `?page=1&limit=12`, con máximo 50.

## 7. Protección del formulario (`POST /leads`)

- 15 envíos por hora por IP (las IP móviles en Colombia se comparten; es el último filtro, no el principal).
- Honeypot: si llega lleno, se responde como si todo saliera bien, sin guardar ni enviar correo.
- **Tiempo mínimo de llenado: pendiente de decisión.** Una hora enviada por el navegador se puede falsificar, así que no se usa. Opciones: A (endpoint nuevo con token firmado por el servidor), B (desafío antibots de un tercero) o C (sin esta verificación; recomendada para lanzar y medir). Detalle en la Skill web-security-review.
- Duplicados: mismo teléfono, producto, mensaje y respuesta a la casilla comercial en 30 minutos no crean otro lead. Se garantiza con un bloqueo dentro de la transacción, no con un índice.
- Validación con Zod en el backend: longitudes máximas, teléfono colombiano normalizado con +57, correo opcional válido, máximo 2 enlaces por mensaje, producto o servicio existente y publicado, y casilla de autorización con la `policyVersion` vigente.
- Todo error del formulario ofrece "Escribir por WhatsApp".

## 8. Carga del catálogo

1. Los datos viven en `backend/data/catalog/`.
2. `scripts/load-catalog.ts` valida todo con Zod, sube las imágenes nuevas a Cloudinary y hace upsert por slug en una sola transacción.
3. `--dry-run` muestra los cambios sin escribir. Si apunta a producción, pide escribir `PRODUCCION`.
4. Un producto solo se archiva si el archivo lo marca `ARCHIVED`. Que falte en el archivo **no** lo archiva: el script se detiene y lo reporta. Nunca se borra.
5. Si la escritura en la base falla, el script borra de Cloudinary las imágenes que subió en esa corrida.
6. Después de cargar en producción, se recompila y se despliega el frontend para actualizar el prerender y el sitemap.

### Cotizaciones: `scripts/leads.ts` (aprobado)
Herramienta local, con credenciales de administración. Solo: consultar, filtrar, marcar como contactada y registrar el retiro del consentimiento comercial (esta última decidida el 23 de noviembre). No cierra, no borra ni edita cotizaciones.

## 9. SEO

### Línea base de Search Console (9 de abril a 14 de noviembre de 2026)
- 259 clics, 4.858 impresiones y posición media de 5,4. El 83 % de las impresiones viene del celular.
- **"funtec":** 223 impresiones, posición 5,3 y 1 clic. **Meta: primera posición.**
- **"fábrica de bumpers en Bogotá":** 102 impresiones y 3 clics. Va a `/productos/bumpers`.
- **"lujos para tractomulas / camiones en acero inoxidable":** unas 200 impresiones, en las posiciones 3 a 6.
- Hoy Google tiene la portada en tres URLs. La web nueva usa un solo canonical: `https://www.inoxidablejf.com`.

### Palabras clave (Search Console + Ahrefs, noviembre de 2026)
Todas las frases del nicho tienen menos de 100 búsquedas al mes; importa usar las variantes reales.
- Los clientes dicen **"lujos"**, no "accesorios". Decir **"camiones"** además de "tractomulas".
- `/`: **FUNTEC**; "lujos en acero inoxidable para tractomulas y camiones en Bogotá"; "fábrica de lujos para tractomulas y camiones".
- `/productos/bumpers`: "bumpers para tractomulas y camiones", "fábrica de bumpers en Bogotá". Nunca "bumper" solo: es de carros particulares.
- `/productos/tanques`: "tanques de combustible en acero inoxidable para camiones y tractomulas".
- `/productos/cajas-de-herramientas`: "cajas de herramientas" y "cajones de acero inoxidable para camiones".
- `/productos/guardabarros`: "guardabarros en acero inoxidable para camiones" ("guardapolvos" como sinónimo).
- `/productos/viseras`: "viseras para tractomulas y camiones". Las búsquedas por modelo esperan a que se confirmen las marcas.
- Bogotá es la ciudad principal. No se crean páginas por ciudad.

### Decidido
- Título de la portada: **"FUNTEC – Inoxidable JF | Lujos en acero para camiones"**. No se recorta la marca para cumplir una longitud.
- Schema `LocalBusiness` (sin subtipos automotrices) con la dirección confirmada de la sección 1; código postal y coordenadas se omiten hasta confirmarlos (nunca se inventan). Debe coincidir con Google Maps. `Product` con `brand` FUNTEC, `material` solo si es acero inoxidable, sin precio. Nunca reseñas ni valoraciones.
- `lang="es-CO"`, sitemap, robots y Open Graph con foto real. Previews con `noindex`.

## 10. Diseño

- **Mobile first:** estilos base para el celular y `min-width` para ampliar. Breakpoints 480, 768, 1024 y 1440.
- Validar en 360, 390, 768, 1024 y 1440 px. **La versión móvil decide la aprobación.**
- Sin scroll horizontal y nada que dependa de hover.
- Objetivos táctiles: **44 × 44 px** en botones, CTAs, menú, botón flotante y casillas; **24 × 24 px** en enlaces dentro de un texto o del footer (WCAG 2.2 AA).
- Marca: negro y grises acero, verde `#A4D600` como acento (nunca como texto sobre blanco), botones verdes con texto negro. Archivo Expanded ExtraBold y Archivo. Detalle en la Skill `funtec-brand`.
- La sección de marcas de vehículos está aprobada, pero no se muestra mientras la lista esté vacía.

## 11. Hosting y migración

- **Frontend:** Vercel, con versiones de prueba privadas sin costo durante el desarrollo. Antes de lanzar hay que decidir entre Vercel Pro (US$20 al mes, un puesto) y Cloudflare Pages: el plan Hobby no permite uso comercial.
- **API:** necesita un servidor siempre encendido por los reintentos del correo; no puede ir en funciones serverless. Se decide en la fase 9, junto con la base de datos (PostgreSQL con SSL).
- **El sitio actual** (repo `inoxidable-jf`, Next.js) no se toca hasta que se autorice la migración.
- **Migración:** proyecto nuevo `funtec-web` en Vercel, 301 para las URLs viejas, mover los dominios dentro de Vercel sin tocar el DNS, crear `api.inoxidablejf.com` y revisar Search Console a los 7, 30 y 90 días.

## 12. Fases

1. Repositorio y Skills ← actual
2. Backend base
3. PostgreSQL y Prisma
4. Módulos, API, script de carga y correo
5. Frontend base
6. Landing mobile first
7. Integración
8. SEO, pruebas y seguridad
9. Hosting, despliegue de prueba y migración (con autorización expresa)

## 13. Pendientes que afectan el código

- Proveedor para **enviar** el aviso de cotización (Brevo es el candidato; Resend también sirve). El receptor ya está decidido: ventas@inoxidablejf.com.
- Tiempo mínimo de llenado: opción A, B o C.
- Plazo de conservación de las cotizaciones y procedimiento de supresión (Ley 1581).
- Cómo se marca un "reclamo en trámite" (Ley 1581, 2 días hábiles) en la v1, que no tiene panel.
- Lista confirmada de marcas de vehículos.
- Código postal y coordenadas del taller.
- Datos legales de la política de tratamiento de datos (incluida la finalidad comercial como autorización aparte) y revisión de un abogado.
- Hosting de producción del frontend, la API y la base de datos.
- Nombre exacto del archivo del logo para fondo claro.
