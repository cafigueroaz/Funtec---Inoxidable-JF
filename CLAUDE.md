# CLAUDE.md — funtec-web

Contexto y reglas para trabajar en este repositorio. Las decisiones del proyecto están en `PROJECT_BRIEF.md`: léelo antes de cualquier tarea.

## Reglas de oro

- **No modifiques producción.** No toques www.inoxidablejf.com, el repo `inoxidable-jf`, Vercel, DNS ni Cloudflare sin autorización expresa de Cristian.
- **No instales dependencias, no instales Skills nuevas, no ejecutes migraciones contra bases remotas y no despliegues** sin aprobación.
- **No cambies el stack** sin consultarlo.
- Trabaja por fases. Al cerrar cada una: compila, prueba, actualiza el README, resume qué se hizo y qué falta, y escribe la bitácora de la fase (ver "Bitácora de fases").
- Inspecciona antes de modificar y nunca sobrescribas un archivo sin leerlo.
- Si hay varias alternativas, explica brevemente las ventajas de cada una y recomienda una.
- Sin sobreingeniería: la tecnología está al servicio del negocio.

## Repositorio público

Todo lo que se sube aquí lo puede ver cualquiera. **Nunca** subas:
- `.env`, claves, tokens ni contraseñas (solo `.env.example`, con valores ficticios).
- Correos personales, datos de clientes ni cotizaciones reales.
- Precios ni costos de trabajos.
- Fotos con placas visibles.
- Respaldos de la base, exportaciones de cotizaciones, artefactos generados ni archivos temporales.

Antes de cada commit, revisa `git status` y `git diff --cached`. Antes de publicar el repo y antes de cada push, revisa también el historial (`git log -p`): si un secreto llegó a un commit, se cambia la credencial y se limpia el historial. Detalle en la Skill `web-security-review`.

## Bitácora de fases (solo local, nunca se sube)

Al cerrar cada fase, después del commit, escribe `bitacora/fase-NN-<nombre-corto>.md` (por ejemplo, `bitacora/fase-04-modulos-api.md`). La carpeta `bitacora/` está en `.gitignore`: **nunca se sube a GitHub** ni se agrega con `git add -f`. Cristian la lee desde el celular, así que:

- Español sencillo, frases cortas y listas en vez de tablas anchas.
- Nada de claves, contraseñas, cadenas de conexión ni datos de clientes.

Partes, en este orden:
1. **Fase N — nombre — fecha.** Estado: commit (hash corto), si ya se hizo push y el resultado del CI. Si el push o el CI llegan después, se actualiza esa línea.
2. **Qué se hizo**, en 5 a 10 puntos.
3. **Decisiones** que se tomaron y por qué.
4. **Cómo se comprobó**: pruebas y revisiones, con su resultado.
5. **Qué queda pendiente** y qué tiene que hacer Cristian.
6. **Comandos nuevos** que conviene recordar.

Si la fase se reabre o algo cambia después, se actualiza el mismo archivo y se anota la fecha del cambio.

## Stack (decidido)

- **Frontend:** Angular 22, TypeScript strict, componentes standalone, SCSS, Signals, RxJS cuando haga falta, `@lucide/angular` y prerender (SSG). Crear la app con `npx @angular/cli@22` (el CLI global del PC es la 21).
- **Backend:** Node 24.15+ (rama 24), Express 5, TypeScript, ESM, REST `/api/v1`, monolito modular.
- **Datos:** PostgreSQL + **Prisma 7 con versión exacta** (sin `^` ni `~`; nunca `prisma@latest`), `@prisma/adapter-pg`. Nunca MongoDB. Todas las dependencias con versión exacta y `package-lock.json` versionado.
- **Otros:** Zod 4, Helmet, CORS con lista blanca, rate limit, pino, Cloudinary (solo desde el script de carga), Swagger con `zod-to-openapi` v9 solo en desarrollo.
- **v1 sin login:** no hay JWT, jose, bcryptjs, usuarios, panel ni rutas de administración. La API solo lee el catálogo y recibe cotizaciones.
- **No usar:** Tailwind, Bootstrap, Angular Material, NgRx.

## Mobile first (obligatorio)

- Estilos base para el celular y `min-width` para ampliar. Breakpoints: 480, 768, 1024 y 1440.
- Validar en 360, 390, 768, 1024 y 1440 px. **La versión móvil decide la aprobación.**
- Sin scroll horizontal y nada que dependa de hover.
- Objetivos táctiles: 44 × 44 px en botones, CTAs, menú, botón flotante y casillas; 24 × 24 px en enlaces dentro de un texto o del footer.

## Marca y contenido

- **FUNTEC**, con C. Nunca escribir el grado del acero. No inventar datos, certificaciones, reseñas ni fotos.
- El material que se destaca es el **acero inoxidable**; los demás materiales no se promocionan.
- No nombrar marcas ni modelos de vehículos hasta que `PROJECT_BRIEF.md` confirme la lista; la sección de marcas no se muestra mientras esté vacía.
- Los datos de contacto salen solo de `PROJECT_BRIEF.md`, y en el código de `frontend/src/app/core/business-info.ts`.
- Detalle en la Skill `funtec-brand`.

## Skills del proyecto (`.claude/skills/`)

| Skill | Cuándo |
|---|---|
| `funtec-brand` | Textos, colores, logo, imágenes y revisión de pantallas |
| `technical-seo` | Páginas, metadatos, rutas, datos estructurados, sitemap y GA4 |
| `nodejs-express-typescript` | Módulos, rutas, validaciones, script de carga y diseño de la API |
| `postgresql-prisma` | `schema.prisma`, migraciones, permisos y consultas |
| `web-security-review` | Al terminar un módulo, al cerrar cada fase y antes de desplegar |
| `webapp-testing` | Pruebas con Playwright en las 5 resoluciones |
| `modelo-y-esfuerzo` | Al empezar una tarea o una fase: qué modelo y qué esfuerzo usar |
| `rapida` | Solo cuando Cristian escribe `/rapida <pregunta>`: respuesta corta con Haiku |

Las Skills oficiales (frontend-design, angular-developer, angular-new-app y las de Prisma 7) **todavía no están instaladas**: se revisan y se aprueban antes.

Las seis Skills técnicas (v3.1) quedaron aprobadas el 6 de diciembre de 2026; `modelo-y-esfuerzo` y `rapida` se crearon ese mismo día a pedido de Cristian. Cualquier cambio a una Skill se aprueba antes. Durante la fase 4, con la aprobación de Cristian en cada paso, `nodejs-express-typescript` pasó a v3.4 (OpenAPI en `src/docs/`, worker, correo, carga del catálogo y `leads` tal como quedaron implementados) y `postgresql-prisma` a v3.2 (reclamo de notificaciones corregido).

## Antigravity

Antigravity no lee `CLAUDE.md` ni `.claude/skills/` por sí solo. Por eso:
- `AGENTS.md` carga este archivo completo.
- `.agents/skills.json` le indica que use las Skills de `.claude/skills/`.

Las reglas se editan solo en este archivo y las Skills solo en `.claude/skills/`. No se duplican en `.agents/`.

## Comandos

### Backend (`backend/`, desde esa carpeta)

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala desde `package-lock.json` (la primera vez se usó `npm install`) |
| `npm run dev` | API con recarga (`tsx watch --env-file=.env`). Con `SWAGGER_ENABLED=true` en `.env`, la documentación queda en `http://localhost:3000/api/v1/docs/` (solo desarrollo; con `NODE_ENV=production` el proceso no arranca) |
| `npm run build` | Compila `src/` a `dist/` (sin pruebas) |
| `npm start` | `node dist/server.js` (las variables las pone el entorno) |
| `npm run start:local` | `node --env-file=.env dist/server.js` (copia antes `.env.example` a `.env`) |
| `npm run dev:worker` | Worker de avisos con recarga (`tsx watch --env-file=.env src/worker.ts`). Sin `BREVO_API_KEY` no reclama nada |
| `npm run start:worker` / `npm run start:worker:local` | `node dist/worker.js` (variables del entorno) / con `--env-file=.env` |
| `npm run catalog:load -- [--dry-run] [--dir <carpeta>] [--images-dir <carpeta>]` | Carga el catálogo de `backend/data/catalog/` (con Cloudinary). Local, con la conexión de administración (`.env.admin`). Valida todo antes de tocar nada; pide confirmación (`PRODUCCION` si la base no es local). `--cleanup` y `--cleanup-unused` borran imágenes pendientes de Cloudinary |
| `npm run leads -- <comando>` (`list`, `show`, `contact`, `withdraw-marketing`) | Cotizaciones desde la terminal: consultar, filtrar, marcar contactada y registrar el retiro del consentimiento comercial. Nada más |
| `npm run typecheck` / `npm run lint` | TypeScript sin emitir / ESLint |
| `npm run test:unit` | Vitest sobre `src/` |
| `npm run test:integration` | Vitest + Supertest sobre `test/` (incluye `test/db/` y `test/api/`, que necesitan PostgreSQL y `funtec_test` migrada, y `test/docs/`, que arranca `src/server.ts` como proceso aparte para comprobar que producción nunca carga la documentación) |
| `npm run db:up` / `npm run db:down` | Levanta / apaga PostgreSQL 18 local en Docker (`docker-compose.yml`, lee `.env.admin`) |
| `npm run db:generate` | `prisma generate`: cliente en `src/generated/prisma` (no se versiona; hay que correrlo en un clon nuevo antes de `typecheck`) |
| `npm run db:migrate` | `prisma migrate dev` sobre `funtec_dev` (conexión de administración) |
| `npm run db:migrate:test` | `prisma migrate deploy` sobre `funtec_test` |
| `npm run db:seed` | Datos de ejemplo ficticios; se niega si la base no es local |

- Base de datos: dos roles (`funtec_admin` dueño del esquema, `funtec_app` mínimo privilegio) y dos bases (`funtec_dev`, `funtec_test`). Variables en `backend/.env` (API) y `backend/.env.admin` (administración, solo en el PC), documentadas en `backend/.env.example`.
- Nunca se edita una migración ya aplicada: se crea una nueva. Toda tabla o columna nueva trae sus `GRANT` y se actualiza `test/db/permissions.test.ts`.
- `overrides.effect` en `package.json` fija un paquete indirecto de la CLI de Prisma por una vulnerabilidad; se puede quitar cuando Prisma 7 suba su propia versión.
- Windows: ejecuta las pruebas desde una ruta con la unidad en **mayúscula** (`C:\...`). Con `c:\...` en minúscula, Vitest falla con `Cannot read properties of undefined (reading 'config')`.
- `catalog:load` y `leads` usan `tsx --env-file=.env.admin`: necesitan `backend/.env.admin` (en `.env.example` están las variables de Cloudinary, `CATALOG_IMAGES_DIR` y `CATALOG_STATE_DIR`). El manifiesto de imágenes pendientes vive fuera del repositorio (por defecto, `~/.funtec-web`).

*(Los comandos del frontend se completan cuando exista `frontend/`.)*
