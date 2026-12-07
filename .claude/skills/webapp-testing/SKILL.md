---
name: webapp-testing
description: Estrategia y catálogo de pruebas de FUNTEC WEB — unitarias, integración y end-to-end con @playwright/test en Node — para SEO por ruta, seguridad, permisos de PostgreSQL, accesibilidad, rutas inexistentes, regresión visual y experiencia móvil en 360, 390, 768, 1024 y 1440 px. Úsala para escribir o revisar pruebas, antes de cerrar cada fase y antes de cualquier despliegue.
---

# Pruebas — FUNTEC (Playwright para Node)

> **Estado:** v3.1, aprobada por Cristian el 6 de diciembre de 2026. El código de FUNTEC WEB todavía no existe. Lo marcado *(propuesto)* es una carpeta, script o configuración que se confirma al crearla; no es algo que ya exista.

*Skill propia, inspirada en la oficial de Anthropic (que usa Python). Aquí todo es TypeScript con `@playwright/test`.*

## De qué se encarga esta Skill
- **Es responsable de:** cómo se organizan las pruebas y **el catálogo de lo que se prueba**. Cada control de web-security-review, cada regla de technical-seo y cada criterio de accesibilidad tiene aquí su prueba.
- **No se encarga de:** definir las reglas que se prueban. Si una regla cambia, se cambia en su Skill dueña y luego aquí.

## Niveles (separados)
| Nivel | Herramienta | Dónde | Qué cubre |
|---|---|---|---|
| Unitarias | Vitest (backend) y el runner que configure Angular 22 (frontend) | `backend/src/**/*.test.ts` y `frontend/src/**/*.spec.ts` *(propuesto)* | Services, esquemas, utilidades y componentes |
| Integración | Vitest + Supertest, con PostgreSQL en Docker | `backend/test/` *(propuesto)* | API, worker, scripts, permisos de la base y seguridad |
| End-to-end | `@playwright/test` | `frontend/e2e/` | Build prerenderizado + API local |
| Humo después de desplegar | `@playwright/test`, solo `GET` | `frontend/e2e/smoke/` *(propuesto)* | Hosting real: redirecciones, cabeceras y 404 |

- Se corren por separado *(scripts propuestos: `test:unit`, `test:integration` y `test:e2e`)* y todos deben pasar para cerrar una fase.
- Las pruebas de integración se conectan como el **usuario de la API**, no como administrador, para que los permisos reales se pongan a prueba.
- **Nunca** se escribe en producción. Las pruebas de humo contra el dominio real son solo `GET`, se corren con autorización y nunca envían `POST /leads`.

## Resoluciones (la móvil decide la aprobación)
| Proyecto | Ancho × alto |
|---|---|
| movil-360 | 360 × 800 |
| movil-390 | 390 × 844 |
| tablet-768 | 768 × 1024 |
| escritorio-1024 | 1024 × 768 |
| escritorio-1440 | 1440 × 900 |

- Los móviles se ejecutan con `isMobile: true` y `hasTouch: true` en Chromium, y además en un proyecto con el motor **WebKit**.
- **Emular un celular no es probar Safari real en iOS**, y WebKit en Playwright tampoco es el Safari del iPhone. Antes de cerrar las fases 6 y 9 se hace una revisión manual, con lista de chequeo, en un **iPhone real** y en un **Android real** (el celular de Cristian).

## Configuración
- `frontend/playwright.config.ts` con un `project` por resolución.
- `webServer` sirve el **build prerenderizado** con un servidor estático simple *(propuesto: un script de Node sin dependencias)* que **imita al hosting**: sin fallback a `index.html`, con la página 404 real y las mismas cabeceras. Si no lo imita, las pruebas de rutas no valen. `ng serve` no prerenderiza: solo sirve para depurar.
- Localizadores por rol y texto (`getByRole`, `getByLabel`). Nada de esperas fijas.
- Los datos de contacto (como el número de WhatsApp) se leen de `frontend/src/app/core/business-info.ts`, nunca se escriben en la prueba.
- Capturas y reportes no se versionan (`test-results/`, `playwright-report/`). Las **imágenes de referencia visual sí**.

## SEO por ruta (reglas de technical-seo)
Sobre el **HTML del servidor** (`request.get()`, no el DOM del navegador), para `/`, cada `/productos/:slug` y `/politica-de-datos`:
- [ ] Código 200.
- [ ] `<title>` único; en `/`, exactamente "FUNTEC – Inoxidable JF | Lujos en acero para camiones".
- [ ] Meta description presente, específica y distinta entre rutas.
- [ ] Canonical absoluto con `https://www.inoxidablejf.com` y la ruta de la página.
- [ ] Un solo `<h1>` con contenido.
- [ ] Open Graph: `og:title`, `og:description`, `og:url` igual al canonical y `og:image` absoluta.
- [ ] JSON-LD que se puede leer como JSON:
  - `LocalBusiness` en `/` con `name` y `address`, y cada valor igual al de `business-info.ts`.
  - **Las propiedades sin dato confirmado no fallan la prueba por estar ausentes** (hoy `postalCode` y `geo`). Lo que sí falla es que aparezca una propiedad que `business-info.ts` no tiene, porque sería inventada.
  - `Product` con `brand` `{"@type":"Brand","name":"FUNTEC"}`; `material` solo "Acero inoxidable" y solo si el producto lo incluye; **sin** `offers`, `Review` ni `AggregateRating`.
- [ ] El contenido principal (nombres y descripciones de productos) está en el HTML prerenderizado.
- [ ] **Materiales:** "acero inoxidable" aparece en title, description, H1 y JSON-LD solo en productos cuyos datos lo incluyen; hierro pintado, aluminio y otros materiales no aparecen en ninguno de esos lugares ni como categoría o filtro.
- [ ] Ninguna marca de vehículo sin confirmar ni grado de acero en textos, alt ni metadatos (regla de funtec-brand).
- [ ] **Sección de marcas:** con la lista vacía en `business-info.ts`, la sección no se muestra y no hay enlace a ella; con una lista de prueba, solo aparecen esas marcas, como texto y sin imágenes. No existen páginas por marca.
- [ ] `sitemap.xml` válido, con exactamente `/`, la política y los productos publicados; cada URL responde 200 y es canónica.
- [ ] `robots.txt` permite todo y apunta al sitemap en producción; las previews llevan `X-Robots-Tag: noindex`.
- [ ] El build falla si la API no responde durante el prerender (no genera páginas vacías).
- [ ] **Humo en el hosting:** `http://inoxidablejf.com`, `http://www.inoxidablejf.com` y `https://inoxidablejf.com`, con la portada y con una ruta interna, responden 301 a la misma ruta en `https://www.inoxidablejf.com`; las redirecciones de la migración llevan a su destino real; los medios eliminados responden 404.

## Rutas inexistentes
- No basta con que una URL responda 200: con fallback a `index.html`, **cualquier** URL respondería 200 con la portada.
- Para `/no-existe` y `/productos/no-existe`:
  - [ ] Código **404**.
  - [ ] Muestra la página de "no encontrado", no la portada ni un producto.
  - [ ] Lleva `noindex` y no aparece en el sitemap.
- La misma comprobación se repite en la prueba de humo del hosting real.

## Seguridad (controles de web-security-review)
- [ ] **CORS:** un `Origin` permitido recibe `Access-Control-Allow-Origin`; uno no permitido no lo recibe; `POST /leads` con un `Origin` no permitido responde 403.
- [ ] **Rate limit:** la configuración de producción es 15 por hora (prueba unitaria del valor). Con esa ventana, el envío número 16 desde la misma IP responde 429. Cambiar `X-Forwarded-For` no reinicia el conteo.
- [ ] **Honeypot:** con el campo lleno, responde 201 y no deja registro ni notificación.
- [ ] **Autorización obligatoria (A):** sin `acceptedPolicy`, con `false` o con otra `policyVersion`, responde 400 y no guarda nada. Un `consentAt` enviado por el navegador se rechaza; el que se guarda lo pone el servidor, con la versión vigente.
- [ ] **Consentimiento comercial (B):** sin `acceptsMarketing` o con `false`, la cotización se guarda y se notifica igual, con `marketingConsent = false` y sin fecha. Con `true`, se guarda con fecha y versión puestas por el servidor, separadas de las de A. Una fecha comercial enviada por el navegador se rechaza.
- [ ] **Duplicados y consentimiento:** el mismo envío repetido con la casilla comercial marcada no se descarta como duplicado del que no la tenía.
- [ ] **Duplicados bajo concurrencia:** 10 envíos idénticos en paralelo dejan un lead y una notificación.
- [ ] **Errores sin información interna:** se fuerza un error de base (por ejemplo, simulando un fallo de Prisma) y la respuesta 500 solo trae `code` y `message` genéricos, sin "prisma", SQL, nombres de tablas ni stack.
- [ ] **Cabeceras:** la API envía las de `helmet`; el hosting envía CSP, HSTS, `nosniff`, `Referrer-Policy` y `frame-ancestors` (prueba sobre la configuración del hosting y prueba de humo en la preview).
- [ ] **Secretos en artefactos:** un escaneo de `frontend/dist` y `backend/dist` no encuentra cadenas de conexión, claves de Cloudinary ni del correo, ni contenido de archivos `.env`. `backend/dist` no contiene `scripts/`.
- [ ] **Repositorio público:** el mismo escaneo corre sobre los archivos versionados; ningún `.env` (salvo `.env.example`), respaldo de base, exportación de cotizaciones ni dato real de clientes está en git. Los datos de prueba y los seeds son ficticios.
- [ ] **Permisos reales de PostgreSQL** (conectado como usuario de la API): leer el catálogo funciona; insertar un lead funciona; actualizar la notificación con Prisma (incluido `updatedAt`) funciona; actualizar el `status` del lead, cambiar el catálogo, borrar y leer la tabla de migraciones fallan con "permission denied". Los permisos coinciden exactamente con la lista esperada de postgresql-prisma.
- [ ] **Swagger:** con la configuración de producción, `/api/v1/docs` responde 404; arrancar con Swagger activo y `NODE_ENV=production` falla; la instalación de producción no incluye `swagger-ui-express`.
- [ ] **`GET /health`:** responde `200` con exactamente `{ "data": { "status": "ok" } }`, sin versión, entorno, servidor ni datos de la base. No consulta la base: responde 200 aunque la base de prueba esté detenida.
- [ ] **Ningún endpoint devuelve datos de cotizaciones:** `GET /leads`, `GET /leads/:id` y cualquier variante responden 404.
- [ ] **Logs:** durante un envío, la salida del log no contiene el teléfono, el correo ni el mensaje.
- [ ] **Worker:** dos workers a la vez no envían el mismo lead; los fallos siguen el backoff; al quinto intento queda `FAILED`; un bloqueo vencido se recupera.
- [ ] **Scripts locales:**
  - `scripts/load-catalog.ts`: `--dry-run` no escribe; un archivo vacío o inválido no cambia nada; un producto ausente no se archiva; si falla la base, se borran las imágenes subidas en esa corrida (Cloudinary simulado).
  - `scripts/leads.ts`: consulta y filtra; marca como contactada solo la cotización indicada; el retiro del consentimiento comercial pone la fecha de retiro en todas las cotizaciones de ese teléfono y no cambia ningún otro campo; no existe ningún comando para cerrar, borrar o editar.

## Frontend y accesibilidad (en todas las resoluciones)
- [ ] **Sin scroll horizontal:** `document.documentElement.scrollWidth <= window.innerWidth`.
- [ ] **Navegación completa con teclado:** menú, anclas, formulario, envío y WhatsApp se usan solo con Tab, Shift+Tab, Enter y Espacio. El orden es lógico y no hay trampas de foco. El honeypot nunca recibe el foco.
- [ ] **Foco visible** en todo elemento que lo recibe.
- [ ] **Labels y nombres accesibles:** cada campo tiene su `<label>` (se encuentra con `getByLabel`); los botones y los íconos tienen nombre.
- [ ] **Errores del formulario accesibles:** cada error está junto a su campo y enlazado con `aria-describedby`; el campo lleva `aria-invalid`; al enviar con errores, el foco va al primero y el resumen se anuncia (`role="alert"` o una región `aria-live`).
- [ ] **Contraste:** revisión automática con `@axe-core/playwright` (**dependencia pendiente de aprobación**; mientras tanto, Lighthouse y la revisión de los pares de colores de funtec-brand). El verde nunca como texto sobre blanco.
- [ ] **Objetivos táctiles** (en móviles):
  - **Objetivo interno del proyecto: 44 × 44 px** para botones, enlaces del menú, CTAs, botón flotante y casillas, cuando sea viable.
  - **Mínimo de WCAG 2.2 AA (criterio 2.5.8): 24 × 24 CSS px**, con sus excepciones (por ejemplo, enlaces dentro de un párrafo o con espacio suficiente alrededor).
  - No cumplir el mínimo de WCAG es un **fallo**. Cumplir WCAG sin llegar a 44 se **reporta**, pero no falla.
- [ ] Un solo `<h1>` y todas las imágenes con `alt`.
- [ ] **Sin errores en la consola**, incluidos los bloqueos de CSP.

## Flujos
- **Navegación móvil:** abrir el menú, ir a cada ancla y cerrar el menú. Nada depende de hover.
- **Catálogo:** los productos del HTML prerenderizado coinciden con los de la API de prueba; el filtro por categoría cambia la lista.
- **Formulario de cotización:**
  1. Al cargar, **las dos casillas están sin marcar**, cada una con su propia etiqueta; la comercial dice que es opcional.
  2. Sin la casilla de autorización, no se envía y el error se anuncia.
  3. Con datos válidos y la autorización marcada, se envía y se muestra la confirmación: **sin** marcar la casilla comercial, y también marcándola.
  4. Con y sin marca y modelo del vehículo; dejarlos vacíos nunca produce un error.
  5. Aparece "Continuar por WhatsApp" con un enlace `wa.me/<número de business-info.ts>?text=...` que menciona la web y el producto.
  6. Los campos inválidos muestran errores claros junto al campo.
  7. Un 429 o un 400 simulados con `page.route` muestran el mensaje con la opción de WhatsApp.
- **WhatsApp flotante:** visible en móvil y oculto al llegar a la sección de contacto.
- **Página de producto:** carga por slug, con H1 y botón de cotizar; dice "acero inoxidable" solo si el producto lo es.
- **GA4:** con las peticiones a Google bloqueadas por `page.route`, se revisa `window.dataLayer`: `click_whatsapp` con su ubicación, `submit_lead` solo en un envío correcto, `click_call`, y ningún evento con datos personales.
- **Sin administración:** `/admin` y `/login` responden 404.

## Regresión visual
- `expect(page).toHaveScreenshot()` por ruta y por resolución, **comparando contra imágenes de referencia** versionadas en el repo. Guardar capturas sin compararlas no cuenta como prueba.
- Umbral controlado: `maxDiffPixelRatio: 0.01` por defecto. Un umbral más alto se justifica por escrito en la prueba.
- Antes de capturar: animaciones desactivadas, cursor oculto, `document.fonts.ready` resuelto y zonas que cambian solas enmascaradas.
- Las imágenes de referencia se generan **siempre en el mismo entorno** (la imagen Docker oficial de Playwright de la misma versión), porque Windows y Linux dibujan las fuentes distinto.
- Actualizarlas (`--update-snapshots`) solo con revisión: se mira la diferencia en el reporte, se explica el cambio y Cristian lo aprueba en el pull request.

## Lighthouse
- En modo móvil, sobre el build prerenderizado: SEO sin errores, y accesibilidad y rendimiento según las metas de technical-seo. Lighthouse CLI es una dependencia **pendiente de aprobación**; mientras tanto se corre desde Chrome.

## Integridad de las pruebas
- Una prueba que falla no se "arregla" cambiando la aserción: se corrige la causa o se reporta.
- Prohibido ocultar fallos con `test.skip`, `test.fixme`, `waitForTimeout`, timeouts inflados o aserciones demasiado permisivas (como `toBeTruthy` donde hay un valor exacto). Un `skip` solo con un motivo escrito y la aprobación de Cristian.
- En CI, máximo un reintento; una prueba que pasa solo al reintentar se reporta como inestable.

## Pendiente de aprobación
1. **`@axe-core/playwright`** como dependencia de prueba (accesibilidad y contraste automáticos).
2. **Lighthouse CLI** como dependencia de prueba.
3. **iPhone real** para la revisión manual de las fases 6 y 9: ¿hay uno disponible?
4. **Pruebas de humo contra el dominio real:** autorización de Cristian cada vez que se corran.

## Cómo reportar
- Por nivel y por resolución: qué pasó y qué falló, con captura o diferencia visual. Primero los fallos de seguridad y luego los de 360 y 390 px.
