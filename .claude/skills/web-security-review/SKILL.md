---
name: web-security-review
description: Revisión de seguridad de FUNTEC WEB basada en OWASP — superficie de la API, protección del formulario de cotización, consentimiento y datos personales, permisos de PostgreSQL, secretos, logs, CORS y cabeceras. Úsala al terminar un módulo, antes de cerrar cada fase y antes de cualquier despliegue.
---

# Revisión de seguridad — FUNTEC

> **Estado:** v3.1, aprobada por Cristian el 6 de diciembre de 2026. El código de FUNTEC WEB todavía no existe. Lo marcado *(propuesto)* es un nombre, variable o configuración que se confirma al crearlo; no es algo que ya exista.

## De qué se encarga esta Skill
- **Es responsable de:** **qué controles de seguridad deben cumplirse y con qué criterio se aceptan**: superficie pública, protección del formulario, consentimiento, minimización de datos, permisos mínimos, secretos, logs, CORS, cabeceras y CSP.
- **No se encarga de:**
  - Cómo se implementan en Express, el worker y los scripts → **nodejs-express-typescript**.
  - El SQL de los permisos, de los duplicados y del reclamo de notificaciones → **postgresql-prisma**.
  - Las pruebas de cada control → **webapp-testing**, sección "Seguridad".

## Cómo reportar
- Para cada hallazgo: **gravedad** (crítica, alta, media o baja), **archivo y línea**, **qué puede pasar**, **cómo se corrige** y **qué prueba lo comprueba**.
- Primero los críticos. Si no encuentras nada en un punto, dilo.
- No arregles nada sin que te lo pidan; propón el cambio.
- **Cada control de esta lista necesita una prueba automática** en el catálogo de webapp-testing. Un control sin prueba es un hallazgo de gravedad media.

## 1. Superficie pública de la v1 (decidida)
- La API pública **solo** tiene:
  - Lectura del catálogo publicado: `GET /products`, `GET /products/:slug`, `GET /categories`, `GET /services` y `GET /gallery`.
  - `POST /leads`.
  - `GET /health`, que solo dice si el servicio responde.
- **No hay** login, usuarios, JWT, sesiones, panel ni endpoints administrativos. Cualquier ruta que no esté en esta lista, o cualquier `PUT`, `PATCH` o `DELETE`, es **crítico**.
- La administración es local: `scripts/load-catalog.ts` (catálogo) y `scripts/leads.ts` (cotizaciones), desde el PC del propietario, con credenciales de administración de PostgreSQL. **La información de las cotizaciones nunca sale por un endpoint público.**
- Swagger existe solo en desarrollo.
- El repositorio es **público**: cualquier secreto que llegue a git queda expuesto.

## 2. API (Express 5)
- [ ] `helmet()` activo.
- [ ] **CORS:** lista blanca exacta *(propuesto: variable `CORS_ORIGINS`)*; en producción, solo `https://www.inoxidablejf.com`. Métodos `GET` y `POST`, cabecera `Content-Type`, **sin credenciales**.
- [ ] `POST /leads` rechaza con 403 las peticiones cuyo `Origin` venga y no esté en la lista. CORS solo protege navegadores: los clientes sin `Origin` siguen pasando por los demás controles.
- [ ] Rate limit general y holgado en las lecturas.
- [ ] Cuerpo JSON limitado (20 KB basta para `/leads`). La API no recibe archivos.
- [ ] Respuestas de `/leads` y `/health` con `Cache-Control: no-store`.
- [ ] **Swagger:** la validación del entorno impide arrancar con Swagger activo y `NODE_ENV=production`. `/api/v1/docs` responde 404 en producción, y la librería de Swagger no está en la instalación de producción.
- [ ] **`GET /health` (aprobado):** solo confirma que la API responde: `200` con `{ "data": { "status": "ok" } }`. **No consulta la base de datos** (decidido el 23 de noviembre). No expone credenciales, variables de entorno, información de la base, versión, nombre del servidor, tiempo encendido ni detalles de infraestructura.

### IP real y `trust proxy`
- [ ] `trust proxy` configurado **de forma explícita**: el número exacto de proxies delante de la API (por ejemplo, `1`) o las IP o rangos del proxy del hosting, leído de una variable validada. **Nunca `true`.**
- [ ] El rate limit usa `req.ip` calculado con esa configuración. Nunca lee `X-Forwarded-For` ni otras cabeceras a mano.
- [ ] Una cabecera propia del proveedor (por ejemplo, `CF-Connecting-IP`) solo se usa si la API **solo** acepta tráfico que pasa por ese proveedor. Si no, cualquiera la puede falsificar.
- [ ] Criterio de aceptación: enviar `X-Forwarded-For` con valores inventados no cambia la IP que cuenta el limitador.

## 3. Formulario de cotización (`POST /leads`)
Las IP de los operadores móviles en Colombia se comparten entre muchos usuarios, y la mayoría de los clientes entra desde el celular. El límite por IP es el último filtro, no el principal, y todo mensaje de error ofrece "Escribir por WhatsApp" para no perder al cliente.

### Rate limit
- [ ] **15 por hora por IP** (decidido). Al pasarlo, 429 con un código de error; el formulario muestra la opción de WhatsApp.
- [ ] **Con una sola instancia** de la API, el almacén en memoria basta (se reinicia con cada despliegue; es aceptable).
- [ ] **Con más de una instancia o autoescalado**, el conteo en memoria se multiplica por el número de instancias: hace falta un **almacén compartido**. Ver "Pendiente de aprobación".
- [ ] Se registran los 429 (cantidad y ruta, sin la IP completa) para ajustar el límite si bloquea clientes reales.

### Honeypot (sin afectar la accesibilidad)
- [ ] Un campo con un nombre que no active el autocompletado del navegador (no `email`, `phone`, `website` ni `name`), con `autocomplete="off"`.
- [ ] Dentro de un contenedor con `aria-hidden="true"`, fuera de la pantalla con CSS, y el campo con `tabindex="-1"`: no se ve, no se alcanza con Tab y el lector de pantalla no lo anuncia.
- [ ] Si llega lleno, se responde igual que un envío correcto, sin guardar ni notificar.

### Tiempo mínimo de llenado: **en espera de decisión** (no se elimina ni se recupera sin aprobación)
- **Por qué no se usa la versión anterior:** una hora enviada por el navegador (cuándo se abrió el formulario) la puede cambiar cualquiera que programe un bot. Como control no protege; solo le estorbaría a una persona real que llena rápido con autocompletar.
- **Por qué no se resuelve sin cambios:** el servidor tendría que entregar una marca de tiempo firmada cuando se abre el formulario. La página está prerenderizada (su HTML se genera en el build, no en cada visita), así que esa marca solo puede venir de una petición en tiempo de ejecución, y hoy no hay ningún endpoint aprobado para eso.
- **Alternativa segura (opción A):** `GET /api/v1/leads/form-token`.
  - Al mostrarse el formulario, el navegador pide un token. El servidor lo arma con la hora de emisión y un valor aleatorio, y lo firma con HMAC-SHA256 y un secreto que solo tiene la API.
  - `POST /leads` exige el token, verifica la firma (comparación de tiempo constante) y lo acepta solo si tiene entre 3 segundos y 2 horas de emitido.
  - Sin base de datos ni datos personales. Reutilizar un token lo frenan el rate limit y los duplicados.
  - Costo: un endpoint público nuevo, un secreto más en el servidor y una petición extra en el formulario.
- **Otras opciones:** **B**, un desafío antibots de un tercero (por ejemplo, Cloudflare Turnstile): sin endpoint propio, pero con script externo, cambios en la CSP y otro proveedor que trata datos. **C**, seguir sin esta verificación.
- **Recomendación:** lanzar con **C** y medir. Con el volumen esperado, el honeypot, el límite por IP, los duplicados y la validación deberían bastar. Si llega spam que pase esos filtros, implementar **A**. Es una recomendación: la decisión es del propietario (ver "Pendiente de aprobación").

### Duplicados
- [ ] **Ventana de 30 minutos** sobre la misma huella (teléfono normalizado + producto o servicio + mensaje normalizado + la respuesta a la casilla comercial), calculada en el servidor. La casilla comercial entra en la huella para que un reenvío que sí la marca no se pierda como duplicado.
- [ ] **Atómico frente a peticiones simultáneas:** consultar y luego insertar sin protección no es suficiente, y un índice tampoco lo garantiza. El mecanismo (bloqueo de transacción) está en postgresql-prisma.
- [ ] El duplicado recibe la misma respuesta que un envío nuevo y no genera otra notificación.
- [ ] Criterio de aceptación: 10 envíos idénticos en paralelo dejan **una** cotización y **una** notificación.

### Validación de entrada
- [ ] Con el esquema Zod compartido del módulo `leads` (detalle en nodejs-express-typescript), aunque el frontend ya valide.
- [ ] Esquema estricto: los campos desconocidos se rechazan, incluido cualquier `consentAt` o `createdAt` que mande el navegador.
- [ ] Longitud máxima en todos los campos.
- [ ] Texto limpio: se recortan espacios y se quitan caracteres de control. No se convierte a HTML al guardar; se escapa al mostrarlo (Angular ya escapa; la plantilla del correo también debe escapar).
- [ ] Teléfono colombiano válido, normalizado con +57. Correo opcional pero válido. Marca y modelo del vehículo **opcionales** (nunca se exigen), texto corto.
- [ ] Mensaje con máximo 2 enlaces.
- [ ] Si viene un producto o servicio, debe existir y estar publicado.
- [ ] La respuesta 201 no devuelve el id del lead ni dice si fue nuevo, duplicado u honeypot.

## 4. Consentimientos y datos personales (Ley 1581)
Son **dos autorizaciones independientes** (decidido el 23 de noviembre de 2026). Atender una cotización no es lo mismo que enviar publicidad, y una nunca se deduce de la otra.

### A. Autorización para tratar los datos de la cotización (obligatoria)
- [ ] El navegador envía `acceptedPolicy: true` (literal) y `policyVersion`. Si falta o es `false`, 400 y no se guarda nada.
- [ ] `policyVersion` debe ser **igual a la versión vigente configurada en el servidor** *(propuesto: variable `PRIVACY_POLICY_VERSION`)*. Si no coincide (por ejemplo, una página vieja en caché), 400 con un mensaje para recargar.
- [ ] **`consentAt` lo pone el servidor** al guardar, junto con la `policyVersion`. Nunca se acepta una fecha del navegador.
- [ ] La versión que muestra `/politica-de-datos` es la misma que tiene configurada el servidor.

### B. Consentimiento para recibir información comercial (opcional)
- [ ] Casilla aparte, **nunca premarcada**. El navegador envía `acceptsMarketing` (booleano); si no viene, vale `false`.
- [ ] **No condiciona nada:** con `false` o sin el campo, la cotización se guarda, se notifica y se responde igual.
- [ ] Se guarda **separado** de la autorización A: si es `true`, el servidor registra su propia fecha y la versión de la política. Nunca se acepta una fecha del navegador.
- [ ] **Retiro:** el titular puede retirarlo en cualquier momento. Se registra con `scripts/leads.ts` (sección 7): queda la fecha del retiro y deja de valer para todas las cotizaciones de ese teléfono. El retiro no borra la cotización ni cambia la autorización A.
- [ ] En la v1 no se envía publicidad: solo se guarda la decisión. Cualquier envío comercial futuro usa únicamente contactos con este consentimiento vigente.

### Datos personales
- [ ] **Minimización:** el lead guarda solo lo necesario para responder la cotización. No se guardan IP, user agent, ubicación ni datos del navegador.
- [ ] **Conservación y eliminación:** el plazo **no está definido** y no se inventa. Ver "Pendiente de aprobación".
- [ ] **Minimización:** el lead guarda solo lo necesario para responder la cotización. No se guardan IP, user agent, ubicación ni datos del navegador.
- [ ] **Conservación y eliminación:** el plazo **no está definido** y no se inventa. Ver "Pendiente de aprobación".
- [ ] **Reclamos (Ley 1581, art. 15):** cuando llega un reclamo completo, el dato debe quedar marcado como "reclamo en trámite" en máximo 2 días hábiles. En la v1 no hay herramienta aprobada para marcarlo. Ver "Pendiente de aprobación".

## 5. Notificaciones y correo
- [ ] **Recepción y envío son cosas distintas:**
  - **Recepción:** `ventas@inoxidablejf.com` ya recibe correo con Cloudflare Email Routing, que lo reenvía al correo personal de Cristian (ese correo personal nunca va en el repo).
  - **Envío** de los avisos de cotización: necesita un proveedor de correo (SMTP o API) con su verificación de dominio (SPF, DKIM y DMARC en Cloudflare). **No está configurado**; el proveedor está pendiente (Brevo es el candidato).
- [ ] El aviso de cada cotización llega a `ventas@inoxidablejf.com`.
- [ ] **La API no envía correos** ni lanza tareas en segundo plano después de responder. El worker los envía (implementación en nodejs-express-typescript).
- [ ] La plantilla del correo escapa todo lo que escribió el cliente. Nada del cliente va en cabeceras (asunto, remitente) sin quitar saltos de línea; el remitente es fijo.
- [ ] El error guardado de un intento fallido es un código o un mensaje corto del proveedor, sin datos personales.

## 6. Base de datos
- [ ] **Dos usuarios de PostgreSQL**, separados (el detalle de los permisos está en postgresql-prisma):
  - **Usuario de la API** *(propuesto: `funtec_app`)*, que usan la API y el worker: lee el catálogo; en `Lead` solo inserta, lee y actualiza las columnas de notificación más `updatedAt`. No borra, no cambia el catálogo, no toca el esquema ni la tabla de migraciones.
  - **Usuario de administración**: migraciones, `scripts/load-catalog.ts` y `scripts/leads.ts`, solo desde el PC del propietario. Su contraseña nunca está en el servidor.
- [ ] **`updatedAt`:** Prisma escribe `updatedAt` en cada actualización (`@updatedAt`). El usuario de la API tiene permiso sobre esa columna y solo sobre esa, además de las de notificación. **Nunca** se resuelve un error de permisos dando `UPDATE` sobre toda la tabla.
- [ ] Los permisos reales coinciden con la lista esperada (lo comprueba una prueba).
- [ ] Conexión a la base de producción siempre con SSL y, si el proveedor lo permite, solo desde IP autorizadas.
- [ ] Las migraciones de producción se corren con el usuario de administración, nunca al arrancar la API.
- [ ] Solo consultas parametrizadas. `$queryRaw` solo con plantilla etiquetada; nunca texto concatenado ni `$queryRawUnsafe`.
- [ ] Las lecturas públicas devuelven solo lo publicado, sin campos internos.

## 7. Scripts locales (`scripts/load-catalog.ts` y `scripts/leads.ts`)
- [ ] El build de producción los excluye y ningún archivo de `src/` los importa.
- [ ] Usan la conexión de administración desde un archivo de entorno local que está en `.gitignore` y nunca se sube al servidor *(propuesto: `backend/.env.admin` con `ADMIN_DATABASE_URL`)*.
- [ ] Antes de escribir en producción piden una confirmación escrita.
- [ ] `scripts/leads.ts` solo hace lo aprobado: **consultar, filtrar, marcar como contactada** y **registrar el retiro del consentimiento comercial**. No cierra, no borra ni modifica cotizaciones de ninguna otra forma.
- [ ] `scripts/leads.ts` muestra los datos en la terminal; no los exporta a archivos salvo que se pida, y nunca dentro del repo.

## 8. Errores y logs
- [ ] El cliente recibe solo `{ "error": { "code", "message", "details"? } }`; `details` solo lista campos inválidos.
- [ ] **Nunca**, en ningún entorno expuesto: stack traces, mensajes de Prisma o PostgreSQL, SQL, nombres de tablas ni rutas de archivos.
- [ ] Logs sin nombre, teléfono, correo, mensaje, datos del vehículo, tokens, contraseñas, cookies ni secretos (con `redact` de pino; los cuerpos de petición no se registran).
- [ ] Los logs del lead llevan solo su id, el resultado y el código de error.

## 9. Secretos y repositorio público
El repositorio de GitHub es **público**: todo lo que entra a git, incluido el historial, lo puede ver cualquiera.
- [ ] **Nunca en el repo:** archivos `.env` ni `.env.*` (salvo `.env.example`), contraseñas, tokens, claves de API, credenciales de Cloudinary o del correo, cadenas de conexión, ni datos reales de clientes o cotizaciones. Esto incluye seeds, datos de prueba y capturas: siempre con datos ficticios.
- [ ] `.env.example` solo con **valores ficticios** que no funcionen en ningún entorno.
- [ ] **Antes de publicar el repo y antes de cada push:** revisar `git status`, `git diff --cached` y el **historial** (`git log -p`) buscando secretos o datos reales. Si un secreto llegó a un commit, borrarlo del archivo no basta: se cambia la credencial y se limpia el historial antes de publicar.
- [ ] **Respaldos, temporales y artefactos:** copias de la base (`*.dump`, `*.sql` de respaldo), exportaciones de cotizaciones, manifiestos del script de carga, fotos originales, `dist/`, `coverage/`, `test-results/`, `playwright-report/` y archivos temporales del editor nunca se suben. El `.gitignore` los cubre; si aparece uno nuevo, se agrega antes del commit.
- [ ] Variables validadas al arrancar: si falta una, el proceso no inicia.
- [ ] El servidor de la API solo tiene: la conexión del usuario de la API, las claves del proveedor de correo, los orígenes de CORS, la versión de la política y la configuración de `trust proxy`. **El secreto de Cloudinary y la conexión de administración solo existen en el PC del propietario.**
- [ ] Nada secreto llega al frontend ni a los artefactos del build.
- [ ] El escaneo de secretos de GitHub (y su protección al hacer push) está activo en el repo.

## 10. Frontend y hosting
- [ ] Sin `innerHTML` ni `bypassSecurityTrust*` con datos externos.
- [ ] `environment.ts` solo con valores públicos.
- [ ] Cabeceras en el hosting: CSP estricta, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy` y `frame-ancestors 'none'`.
- [ ] CSP compatible con el prerender: `autoCsp` de Angular en vez de `'unsafe-inline'`; permitidos solo la API, Cloudinary y los dominios que indica Google para GA4. La consola no muestra bloqueos de CSP.
- [ ] Enlaces externos con `target="_blank"` llevan `rel="noopener noreferrer"`.
- [ ] El build de producción no tiene rutas `/admin` ni `/login`.

## 11. Dependencias
- [ ] Versiones exactas (sin `^` ni `~`) y `package-lock.json` en el repo. Instalación con `npm ci`.
- [ ] `npm audit` sin vulnerabilidades altas o críticas sin explicar.
- [ ] Nada instalado que no esté aprobado en PROJECT_BRIEF.md. No se agrega una cola, Redis ni un servicio externo sin justificarlo y aprobarlo.

## Pendiente de aprobación
1. **Tiempo mínimo de llenado:** opción A (token firmado con endpoint nuevo), B (desafío antibots de un tercero) o C (sin esta verificación; la recomendada para lanzar). Detalle en la sección 3.
2. **Almacén compartido del rate limit** (una tabla en PostgreSQL o Redis), solo si el hosting de la API usa más de una instancia. Se decide con el hosting en la fase 9.
3. **Plazo de conservación** de las cotizaciones (y de las copias de seguridad que las contienen), y **procedimiento para atender una solicitud de supresión** de un titular. Debe quedar en PROJECT_BRIEF.md y en la política de datos.
4. **Valor de `trust proxy`:** depende del hosting de la API (fase 9).
5. **Proveedor para enviar correos** desde `ventas@inoxidablejf.com` (Brevo es el candidato) y su verificación de dominio.
6. **Cómo se marca un "reclamo en trámite"** en la v1 (por ejemplo, una función más de `scripts/leads.ts`). Hoy no está aprobada ninguna, y la ley da 2 días hábiles.

## Complemento
Si tu versión de Claude Code trae `/security-review`, úsalo también sobre los cambios pendientes.
