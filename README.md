# funtec-web

Nueva plataforma web de **FUNTEC – Inoxidable JF**: un taller de Bogotá que fabrica a la medida lujos y piezas en acero inoxidable para tractomulas, camiones y volquetas.

> Estado: **Fase 2 — backend base completada.** Existe `GET /api/v1/health`; todavía no hay base de datos ni el resto de la API.

## Estructura

```
funtec-web/
├── frontend/          Angular 22 + SSG (se crea en la fase 5)
├── backend/           Express 5 + TypeScript + Prisma 7 + PostgreSQL (se crea en la fase 2)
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

## Backend (fase 2)

```bash
cd backend
npm ci
cp .env.example .env        # valores de desarrollo; .env no se sube a git
npm run build
npm run start:local         # http://localhost:3000/api/v1/health
```

Verificación: `npm run typecheck`, `npm run lint`, `npm run test:unit` y `npm run test:integration`. La lista completa de comandos está en `CLAUDE.md`. En Windows, corre las pruebas desde una ruta con la unidad en mayúscula (`C:\...`).

## Fases

1. Repositorio y Skills ✔
2. Backend base ← actual
3. PostgreSQL y Prisma
4. Módulos, API, script de carga y correo
5. Frontend base
6. Landing mobile first
7. Integración
8. SEO, pruebas y seguridad
9. Hosting, despliegue de prueba y migración

## Relación con el sitio actual

El sitio publicado en www.inoxidablejf.com (Next.js, repo `inoxidable-jf`) **no se modifica** hasta que la nueva versión esté probada y se autorice la migración.
