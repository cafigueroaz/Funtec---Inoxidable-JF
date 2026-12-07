# funtec-web

Nueva plataforma web de **FUNTEC – Inoxidable JF**: un taller de Bogotá que fabrica a la medida lujos, accesorios y piezas en acero inoxidable y en hierro para tractomulas, camiones y volquetas.

> Estado: **Fase 1 — repositorio y Skills.** Todavía no hay código de la aplicación.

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

## Fases

1. Repositorio y Skills ← actual
2. Backend base
3. PostgreSQL y Prisma
4. Módulos, API, script de carga y correo
5. Frontend base
6. Landing mobile first
7. Integración
8. SEO, pruebas y seguridad
9. Hosting, despliegue de prueba y migración

## Relación con el sitio actual

El sitio publicado en www.inoxidablejf.com (Next.js, repo `inoxidable-jf`) **no se modifica** hasta que la nueva versión esté probada y se autorice la migración.
