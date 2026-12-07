---
name: technical-seo
description: SEO técnico y local de inoxidablejf.com (Angular 22 con prerender). Úsala al crear o cambiar páginas, metadatos, rutas, imágenes, datos estructurados, sitemap, robots, redirecciones o la medición con GA4, y antes de cada lanzamiento.
---

# SEO técnico — FUNTEC

> **Estado:** v3.1, aprobada por Cristian el 6 de diciembre de 2026. El código de FUNTEC WEB todavía no existe. Lo marcado *(propuesto)* es un nombre, script o variable que se confirma al crearlo; no es algo que ya exista.

## De qué se encarga esta Skill
- **Es responsable de:** URLs y canonical, prerender, páginas 404, títulos y descripciones, Open Graph, datos estructurados, palabras clave, alt de imágenes, sitemap y robots, redirecciones de la migración, eventos de GA4 y Core Web Vitals.
- **No se encarga de:** las reglas de contenido y de marcas de vehículos (**funtec-brand**), las cabeceras de seguridad y la CSP (**web-security-review**) ni de cómo se prueba todo esto (**webapp-testing**, sección "SEO por ruta").

## Fuentes de verdad
- Datos del negocio (nombre, teléfono, horario, dirección y redes): **solo PROJECT_BRIEF.md**, a través de `frontend/src/app/core/business-info.ts`. Nunca escritos a mano en metadatos ni en JSON-LD.
- Google Search Central: https://developers.google.com/search/docs
- Schema.org: https://schema.org · Angular SSR y prerender: https://angular.dev/guide/ssr
- La línea base de Search Console está en PROJECT_BRIEF.md.

## Dominio y URLs
- **Canonical único y definitivo: `https://www.inoxidablejf.com`**, con www y HTTPS. No se proponen alternativas.
- `http://inoxidablejf.com`, `http://www.inoxidablejf.com` y `https://inoxidablejf.com` redirigen con **301** a la misma ruta en `https://www.inoxidablejf.com`, en un solo salto si el hosting lo permite, y nunca a la portada si la ruta existe.
- Rutas públicas aprobadas: `/`, `/productos/:slug` y `/politica-de-datos`. No se crean rutas nuevas sin aprobación. Slugs en minúscula, con guiones y sin tildes.
- Las anclas `#productos` y `#contacto` se conservan. No son URLs aparte.
- Los filtros del catálogo no crean URLs indexables: si usan `?category=`, el canonical sigue siendo `/` y no entran al sitemap.

## Prerender (build) frente a tiempo de ejecución
- **Prerenderizadas:** `/`, `/politica-de-datos` y cada `/productos/:slug` publicado. Son todas las páginas públicas de la v1.
- **En tiempo de ejecución** solo ocurre el envío del formulario (`POST /leads`) y los eventos de GA4. Ninguna página pública se arma en el navegador.
- `getPrerenderParams` **corre durante el build**, no cuando alguien visita la página. Pide los slugs publicados a la API, así que la API tiene que estar disponible para el build. Su URL va en una variable de build *(propuesto: `CATALOG_API_URL`; no es secreta)*.
- **Si la API falla, el build falla.** Con error, timeout, respuesta vacía o un total que no coincide con `meta.total`, se lanza un error y no se genera nada. Nunca se usa una lista vacía ni datos viejos como respaldo: un sitio sin productos que "compila bien" es peor que un build fallido.
- `/productos/:slug` se prerenderiza sin respaldo para slugs desconocidos (`fallback: PrerenderFallback.None`). Un slug que no se prerenderizó responde 404, no una página armada en el navegador.
- El contenido del catálogo sale del HTML prerenderizado. El navegador no lo vuelve a pedir al cargar (Angular reutiliza los datos del prerender con su caché de transferencia).
- **Cuando cambia el catálogo** (con `scripts/load-catalog.ts`), se recompila y se despliega el frontend. Un producto nuevo no existe en la web hasta ese despliegue.
- **Verificación después del build** *(script propuesto)*: recorre cada HTML generado y falla si alguno no tiene `<title>`, meta description, canonical, un solo `<h1>` y el contenido principal. Revisa el archivo generado, no el DOM del navegador.

## Páginas que no existen
- El hosting devuelve **404 real** para URLs desconocidas, con una página de "no encontrado" que lleva `noindex` y enlaces a la portada y a WhatsApp.
- **Prohibido el fallback de SPA** (reescribir todo a `index.html`): haría que cualquier URL responda 200 con la portada, y Google lo trata como contenido duplicado.
- Cómo se genera esa página es un **pendiente de aprobación** (ver abajo).

## Cada página
- `<html lang="es-CO">`.
- Un solo `<h1>`. Encabezados en orden, sin saltos.
- **Título único por ruta.** Lo importante va primero, porque Google corta los títulos largos (cerca de 60 caracteres). La longitud es una guía: **nunca se recorta el nombre de la marca para cumplirla**.
  - `/`: **"FUNTEC – Inoxidable JF | Lujos en acero para camiones"** (decidido).
  - `/productos/:slug`: palabra clave del producto primero y marca al final. Ejemplo: "Bumpers para tractomulas y camiones en Bogotá | FUNTEC – Inoxidable JF".
  - `/politica-de-datos`: "Política de tratamiento de datos | FUNTEC – Inoxidable JF".
- **Meta description única por ruta**, específica de esa página y con un llamado a cotizar. Los 155 caracteres son una referencia editorial, no un límite de Google. La de `/` incluye "tractomulas" y "Bogotá", que no caben en el título.
- `link rel="canonical"` absoluto a la versión www de esa misma página.
- Open Graph y Twitter: `og:title`, `og:description`, `og:url` (igual al canonical), `og:image` absoluta (foto real, 1200×630), `og:type` y `og:locale` `es_CO`.
- **Sin contenido duplicado entre rutas:** cada producto tiene su propia descripción; la portada muestra un resumen corto de cada producto, no el texto completo de su página.

## Palabras clave por página
*Vienen de Search Console y del estudio de competencia (Ahrefs, nov. 2026). Todas las frases del nicho tienen menos de 100 búsquedas al mes: importa usar las variantes reales. El vocabulario y la regla de marcas de vehículos son de funtec-brand.*
- `/`: **FUNTEC** (meta: primera posición); "lujos en acero inoxidable para tractomulas y camiones en Bogotá"; "fábrica de lujos para tractomulas y camiones" (el diferencial: FUNTEC fabrica).
- `/productos/bumpers`: "bumpers para tractomulas y camiones", "fábrica de bumpers en Bogotá" (sale en Search Console). "Mataburros" como sinónimo. "Bomper" solo como variante coloquial dentro del texto, nunca en el título ni el H1.
- `/productos/tanques`: "tanques de combustible en acero inoxidable para camiones y tractomulas".
- `/productos/cajas-de-herramientas`: "cajas de herramientas" y "cajones de acero inoxidable para camiones".
- `/productos/guardabarros`: "guardabarros en acero inoxidable para camiones", con "guardapolvos" como sinónimo.
- `/productos/viseras`: "viseras para tractomulas y camiones". Las búsquedas por modelo (visera Kenworth T800, W900, T680) **esperan** a que PROJECT_BRIEF.md confirme las marcas y modelos.
- **Marcas de vehículos:** la sección de marcas está aprobada, pero **no se crean páginas por marca ni por modelo** y no se usan marcas como palabra clave mientras la lista no esté confirmada. Cuando lo esté, solo aparecen como texto dentro de la portada.
- Estribos, persianas, baberos y culatas: "<producto> en acero inoxidable para tractomulas y camiones", **solo si** los datos del producto incluyen acero inoxidable.
- **Materiales (regla de funtec-brand):** el SEO prioriza el acero inoxidable.
  - "Acero inoxidable" va en el título, la descripción y el H1 solo si los datos del producto lo incluyen.
  - Si un producto no es de inoxidable, su palabra clave va sin material ("<producto> para tractomulas y camiones"). Nunca se posiciona como inoxidable.
  - Hierro pintado, aluminio y otros materiales **nunca** van en títulos, H1, metadatos, palabras clave, alt como argumento de venta, páginas ni categorías.
- Ciudades: Bogotá es la principal. **No crees páginas por ciudad.** Otras ciudades solo se mencionan si PROJECT_BRIEF.md confirma que FUNTEC atiende clientes allá.
- Usa las palabras de forma natural, sin repetirlas a la fuerza ni ocultar texto.

## Datos estructurados (JSON-LD)
### `/`: `LocalBusiness`
- Tipo **`LocalBusiness`** (decidido). No uses subtipos automotrices (`AutoRepair`, `AutoBodyShop`, `AutoPartsStore`): describen mal un taller de fabricación.
- **Solo información real**, tomada de `business-info.ts`:
  - `name` "FUNTEC – Inoxidable JF" y `address`, que Google espera como obligatorios.
  - `url` canónica, `logo`, `image` (foto real), `telephone`, `openingHoursSpecification` y `sameAs` (solo con URLs de perfiles confirmadas en PROJECT_BRIEF.md).
  - `description`: taller de fabricación a la medida de lujos en acero inoxidable para tractomulas, camiones y volquetas.
- **Dirección (`PostalAddress`): solo la parte confirmada en PROJECT_BRIEF.md.**
  - Con lo confirmado hoy van `streetAddress`, `addressLocality` "Bogotá", `addressRegion` "Bogotá, D.C." y `addressCountry` "CO".
  - **Pendientes, y por eso se omiten:** `postalCode` y `geo` (coordenadas). Nunca se inventan número, barrio, código postal ni coordenadas para completar el bloque; una propiedad sin dato confirmado simplemente no va.
  - Si en algún momento faltara `streetAddress`, el bloque se publica igual con `name` y el resto de `address` confirmado, y se reporta como mejora pendiente. Nunca se rellena con una dirección aproximada.
- **Debe coincidir con el Perfil de Empresa de Google** (dirección, teléfono y horario). Hoy el Perfil muestra otra dirección y otro horario: Cristian los corrige con los de PROJECT_BRIEF.md antes del lanzamiento. Si el lanzamiento llega primero, se decide si se publica el bloque así (ver "Pendiente de aprobación").

### `/productos/:slug`: `Product`
- `name`, `description`, `image` (fotos reales) y `brand` como `{"@type": "Brand", "name": "FUNTEC"}`.
- `material`: **"Acero inoxidable" solo si los datos del producto lo incluyen.** Los materiales secundarios no van en el marcado. Si el producto no es de inoxidable, `material` se omite.
- **Sin `offers`, precio, disponibilidad, `Review` ni `AggregateRating`.** Sin ellos Google no muestra el fragmento enriquecido de producto; está bien: el objetivo es describir la página, no inventar propiedades comerciales.

### En todas
- Valida con la Prueba de resultados enriquecidos de Google antes de publicar.

## Imágenes
- `NgOptimizedImage` con el loader de Cloudinary: `width`/`height` siempre, `priority` solo en la imagen principal de la vista (LCP) y el resto en carga diferida.
- `alt` descriptivo: pieza + tipo de vehículo, y "en acero inoxidable" solo si la pieza de la foto lo es. Por ejemplo, "Bumper en acero inoxidable instalado en una tractomula". Sin grado de acero y sin marca del vehículo mientras funtec-brand no lo permita.

## Sitemap y robots
- Angular no genera el sitemap: un script lo crea en el build *(script propuesto)* con `/`, cada producto publicado y la política.
- Solo URLs canónicas que responden 200. Nunca URLs con redirección, 404 ni parámetros.
- `lastmod` según la fecha real de actualización de cada producto.
- `robots.txt` que permita todo en producción y apunte al sitemap. No bloquea CSS, JS ni imágenes.
- Las versiones de prueba (previews) llevan `noindex` (cabecera `X-Robots-Tag`) y nunca entran al sitemap.
- Sitemap, robots, canonical y Open Graph usan la misma URL canónica.

## Migración y redirecciones
- **301 solo cuando existe una página o un archivo equivalente real.** Por ejemplo, una imagen vieja de un producto redirige a la imagen nueva del mismo producto.
- **Nunca redirijas en bloque URLs viejas a la portada.** Google lo trata como un 404 disfrazado.
- Las imágenes o videos eliminados sin reemplazo (por ejemplo, `/hero.mp4` si no hay un video nuevo) responden 404.
- La tabla de redirecciones (`/products/*`, `/_next/image?...`, `/hero.mp4`) se arma antes del lanzamiento, URL por URL, a partir de la auditoría (`auditoria-sitio-actual.md`).
- Después de lanzar: enviar el sitemap en Search Console, inspeccionar `/` y comparar a los 7, 30 y 90 días contra la línea base.

## Medición (GA4)
- El ID de GA4 va en la configuración pública del frontend.
- Eventos aprobados:
  - `click_whatsapp`, con el parámetro `ubicacion` (header, hero, producto, flotante, contacto o confirmación).
  - `submit_lead`, solo cuando la API responde que la cotización se recibió.
  - `click_call`.
- GA4 se carga sin bloquear la primera pintura. Ningún evento lleva datos personales (nombre, teléfono, mensaje ni vehículo).
- La política de datos debe mencionar GA4 y sus cookies.

## Rendimiento (Core Web Vitals, en móvil)
- Metas: LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1.
- Fuentes propias en `woff2` con `font-display: swap` y precarga solo de la principal.
- Nada de video en el hero en móvil. JavaScript mínimo en la carga inicial.

## Pendiente de aprobación
1. **Perfil de Empresa de Google:** Cristian corrige la dirección (debe quedar la de PROJECT_BRIEF.md, confirmada de nuevo el 23 de noviembre) y el horario. Si el lanzamiento llega antes, decidir si `LocalBusiness` se publica igual.
2. **Código postal y coordenadas (`geo`)** del taller: se omiten hasta que Cristian los confirme.
3. **URL exacta de Facebook** para `sameAs` (PROJECT_BRIEF.md la marca por confirmar).
4. **Página 404:** cómo se genera (por ejemplo, un `404.html` en la salida del build) depende del hosting, que se decide en la fase 9. Si requiere una ruta nueva en Angular, se aprueba.

## Antes de dar por terminada una página
- [ ] Title y description únicos y específicos, canonical www, `lang="es-CO"`, un H1.
- [ ] Todo eso está en el HTML prerenderizado (lo comprueba el script del build).
- [ ] JSON-LD válido, solo con datos reales y coincidente con el Perfil de Empresa; sin precios ni reseñas; sin propiedades inventadas para completarlo.
- [ ] Ningún material secundario en títulos, metadatos ni palabras clave.
- [ ] La página aparece en el sitemap solo si responde 200 y es canónica.
- [ ] Eventos de GA4 sin datos personales.
- [ ] Lighthouse en móvil sin errores de SEO.
