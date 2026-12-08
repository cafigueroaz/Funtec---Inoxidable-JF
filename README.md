# funtec-web

Nueva plataforma web de **FUNTEC – Inoxidable JF**: un taller de Bogotá que fabrica a la medida lujos y piezas en acero inoxidable para tractomulas, camiones y volquetas.

> Estado: **Fase 4 en curso (pasos 4a, 4b y 4c hechos; falta cerrarla).** Fases 1 a 3 completadas. La API ya lee el catálogo publicado (`GET /products`, `/products/:slug`, `/categories`, `/services`, `/gallery`) y recibe cotizaciones (`POST /leads`), además de `GET /health`. Un worker aparte envía el aviso de cada cotización (4b; el proveedor de correo, Brevo, todavía no está configurado, así que los avisos esperan sin perderse). Dos herramientas locales del propietario cargan el catálogo (con Cloudinary) y consultan las cotizaciones (4c).

## Estructura

```
funtec-web/
├── frontend/          Angular 22 + SSG (se crea en la fase 5)
├── backend/           Express 5 + TypeScript + Prisma 7 + PostgreSQL (fases 2 a 4)
├── .claude/skills/    Skills del proyecto (Claude Code y Antigravity)
├── .agents/           Configuración de Antigravity (apunta a .claude/skills)
├── AGENTS.md          Reglas para Antigravity y otros agentes (carga CLAUDE.md)
├── CLAUDE.md          Reglas de trabajo (fuente única)
├── PROJECT_BRIEF.md   Decisiones del proyecto (fuente de verdad)
└── README.md
```

## Requisitos

- Node.js 24.15 o superior (rama 24)
- npm
- Git
- Docker Desktop (PostgreSQL local)
- Angular CLI 22, usado con `npx @angular/cli@22` (no hace falta instalarlo global)

## Backend (fases 2 y 3)

Necesitas Docker Desktop abierto. Pasos desde un clon nuevo:

```bash
cd backend
npm ci

# 1) Crea backend/.env y backend/.env.admin copiando cada bloque de .env.example
#    y cambiando las claves "cambia-esta-clave-…". Ninguno de los dos se sube a git.
#    La clave de FUNTEC_APP_PASSWORD debe ser la misma que la de DATABASE_URL.

npm run db:up               # PostgreSQL 18 en 127.0.0.1:5432 (crea roles y bases la primera vez)
npm run db:generate         # cliente de Prisma (no se versiona)
npm run db:migrate          # migraciones en funtec_dev
npm run db:migrate:test     # migraciones en funtec_test (la usan las pruebas)
npm run db:seed             # opcional: datos de ejemplo ficticios

npm run build
npm run start:local         # http://localhost:3000/api/v1/health
```

### Documentación de la API (solo desarrollo)

Con `SWAGGER_ENABLED=true` en `backend/.env` y `npm run dev`, Swagger queda en `http://localhost:3000/api/v1/docs/` y el documento OpenAPI en `/api/v1/docs/openapi.json`. Sale de los mismos esquemas Zod que validan la API. En producción no existe: el proceso ni arranca con `SWAGGER_ENABLED=true`, el módulo se carga solo en desarrollo y sus librerías son dependencias de desarrollo.

### Worker de avisos

Es un proceso aparte de la API (`npm run dev:worker`, o `npm run build` y `npm run start:worker:local`). Cada 30 segundos reclama hasta 10 cotizaciones pendientes y envía el aviso a `MAIL_TO` por la API de Brevo. Si un envío falla, reintenta a 1, 5, 15 y 60 minutos; el quinto fallo queda como `FAILED`. Sin `BREVO_API_KEY` arranca, avisa en el log y no reclama nada: las cotizaciones quedan pendientes y no se pierden. Las variables están comentadas en `backend/.env.example` (valores ficticios). La entrega es "al menos una vez": Brevo no documenta idempotencia, así que en un caso raro puede llegar un aviso repetido; cada aviso lleva la referencia de la cotización.

### Herramientas locales (solo en tu PC)

Usan la conexión de **administración** de `backend/.env.admin` y las credenciales de Cloudinary. Nunca se despliegan ni las importa la API.

```bash
npm run catalog:load -- --dry-run     # muestra qué cambiaría, sin tocar nada
npm run catalog:load                  # valida todo, muestra el plan, pide confirmación y aplica
npm run catalog:load -- --cleanup-unused   # borra de Cloudinary lo que ya no se usa (DESPUÉS de desplegar el frontend)
npm run leads -- list --status PENDING
npm run leads -- show <id>            # el id o sus primeros 8 caracteres
npm run leads -- contact <id>         # marca como contactada
npm run leads -- withdraw-marketing <teléfono>
```

El catálogo sale de `backend/data/catalog/` (no se sube a GitHub) y las fotos de `CATALOG_IMAGES_DIR`. En `backend/data/catalog.example/` hay un molde ficticio con su `LEEME.md`. Si algo del catálogo está mal, **no se cambia nada**; que algo falte en el archivo **nunca lo archiva**; contra una base que no es local hay que escribir `PRODUCCION` para confirmar.

Verificación: `npm run typecheck`, `npm run lint`, `npm run test:unit` y `npm run test:integration`. La lista completa de comandos está en `CLAUDE.md`. En Windows, corre las pruebas desde una ruta con la unidad en mayúscula (`C:...`).

### Revisar la base a mano (sin instalar `psql`)

Desde `backend/`, con el contenedor arriba:

```bash
# Tablas de la base de desarrollo
docker compose --env-file .env.admin exec db psql -U funtec_admin -d funtec_dev -c 'dt'

# Productos sembrados
docker compose --env-file .env.admin exec db psql -U funtec_admin -d funtec_dev   -c 'SELECT slug, materials, status FROM "Product" ORDER BY "sortOrder"'

# Permisos de la API sobre la tabla Lead
docker compose --env-file .env.admin exec db psql -U funtec_admin -d funtec_dev -c 'dp "Lead"'
```

Si el puerto 5432 ya lo usa otro PostgreSQL, no lo apagues sin revisar de qué es: cambia el puerto publicado en `docker-compose.yml` y las URLs de los dos archivos `.env`.

## Fases

1. Repositorio y Skills ✔
2. Backend base ✔
3. PostgreSQL y Prisma ✔
4. Módulos, API, script de carga y correo ← actual (4a API ✔; 4b worker y correo ✔; 4c scripts ✔)
5. Frontend base
6. Landing mobile first
7. Integración
8. SEO, pruebas y seguridad
9. Hosting, despliegue de prueba y migración (incluye probar `pg_restore`)

## Relación con el sitio actual

El sitio publicado en www.inoxidablejf.com (Next.js, repo `inoxidable-jf`) **no se modifica** hasta que la nueva versión esté probada y se autorice la migración.
