---
name: postgresql-prisma
description: Modelado relacional, roles y permisos de mínimo privilegio, migraciones, copias de seguridad y consultas atómicas (duplicados y reclamo de notificaciones) para la base PostgreSQL de FUNTEC con Prisma 7. Úsala al cambiar schema.prisma, crear migraciones, ajustar permisos, escribir seeds o consultas con transacciones. Para comandos y API de Prisma, usa además las Skills oficiales de Prisma 7.
---

# PostgreSQL + Prisma 7 — FUNTEC

> **Estado:** v3.2 (8 de diciembre de 2026, fase 4, paso 4b), aprobada por Cristian: la sentencia de reclamo se corrigió al probar el worker (ver "Reclamo de notificaciones"). v3.1 la aprobó Cristian el 6 de diciembre de 2026. Lo marcado *(propuesto)* es un nombre de rol, columna o script que se confirma al crearlo; no es algo que ya exista.

## De qué se encarga esta Skill
- **Es responsable de:** versión e instalación de Prisma, modelo de datos, índices, restricciones, **roles y permisos**, el SQL de los **duplicados** y del **reclamo de notificaciones**, migraciones, seeds, copias de seguridad y restauración.
- **No se encarga de:** qué controles de seguridad se exigen (**web-security-review**), el flujo de la API, el worker y los scripts (**nodejs-express-typescript**) ni el catálogo de pruebas (**webapp-testing**).

## Versión e instalación
- **Prisma ORM 7.** No se migra a Prisma 8 ni a otra versión por iniciativa propia. **Nunca instales `prisma@latest`:** hoy apunta a una versión candidata de Prisma 8.
- **Versión exacta**, sin `^` ni `~`: `prisma`, `@prisma/client` y `@prisma/adapter-pg` con la misma versión de la rama 7, la que se instale en la fase 3 (el 17 de noviembre de 2026 la más reciente era 7.10.1). `package-lock.json` en el repo.
- Generador `prisma-client`, `prisma.config.ts` y `@prisma/adapter-pg` con `pg`. El cliente generado no se versiona (`backend/generated/` está en el `.gitignore` preparado).
- **`prisma generate` va explícito:** en Prisma 7 ni la instalación ni `migrate dev` lo corren solos. *Scripts propuestos:*
  - `"generate": "prisma generate"`.
  - `"build": "prisma generate && tsc -p tsconfig.build.json"`.
  - En CI: `npm ci`, `npx prisma generate` y luego pruebas o build.
- **Nunca MongoDB ni Mongoose.**

## Modelos de la v1
- Category, Product, ProductImage, Service, GalleryItem y Lead. **Sin User.**

## Convenciones del modelo
- Modelos en PascalCase y campos en camelCase (las convenciones de Prisma por defecto).
- Ids `String @id @default(uuid(7))`. Es sintaxis válida en Prisma 7: no la cambies por UUID v4.
- Fechas: `createdAt @default(now())` y `updatedAt @updatedAt`, ambas `@db.Timestamptz(3)`.
- Textos con límite: `@db.VarChar(n)`. Textos largos con `@db.Text`, pero validados en Zod.
- Slugs `@unique`, en minúscula, con guiones y sin tildes.
- **Sin precios, inventario ni stock** en ninguna tabla.
- Enums:
  - `PublicationStatus`: DRAFT, PUBLISHED, ARCHIVED.
  - `Material` *(propuesto)*: STAINLESS_STEEL, PAINTED_IRON, ALUMINUM, OTHER.
  - `LeadStatus`: PENDING, CONTACTED, CLOSED. En la v1 ninguna herramienta pone CLOSED (`scripts/leads.ts` solo marca CONTACTED); el valor queda del modelo aprobado.
  - `NotificationStatus`: PENDING, SENDING *(nuevo, propuesto: lo usa el reclamo atómico)*, SENT, FAILED.
- **Product:** `materials Material[]` *(propuesto)*, con un CHECK que exige al menos uno.
  - **El acero inoxidable es el material que se destaca** (decidido el 23 de noviembre). Los demás valores existen para registrar la realidad en la gestión interna, no para crear categorías, filtros ni páginas (regla de funtec-brand).
  - Las categorías del catálogo son tipos de pieza (bumpers, tanques…), nunca materiales.
- **ProductImage:** `publicId` de Cloudinary y medidas, no la URL completa.
- **Lead** (solo lo necesario para responder la cotización). Nombres de columnas nuevas: *propuestos*.
  - Contacto: `name`, `phone` (normalizado +57), `email?`.
  - Pedido: `vehicleBrand?` y `vehicleModel?` (opcionales, decididos; `VarChar` corto), `productId?`, `serviceId?`, `message`.
  - Autorización obligatoria (A): `consentAt` y `policyVersion`, ambos puestos por el servidor.
  - Consentimiento comercial opcional (B), **independiente de A**: `marketingConsent` (booleano, por defecto `false`), `marketingConsentAt?`, `marketingPolicyVersion?` y `marketingConsentWithdrawnAt?`. CHECK: `marketingConsentAt` y `marketingPolicyVersion` existen si y solo si `marketingConsent` es `true`.
  - Control: `dedupeHash`, `status`, `contactedAt?`.
  - Notificación: `notificationStatus`, `notificationAttempts`, `notificationNextAt`, `notificationLockedUntil?`, `notificationLastError?`, `notifiedAt?`.
  - **No se guardan** IP, user agent ni ubicación.

## Relaciones y borrado
- Category → Product: `onDelete: Restrict` (no se borra una categoría con productos).
- Product → ProductImage: `onDelete: Cascade`.
- Product → GalleryItem y Product/Service → Lead: opcionales, `onDelete: SetNull`.
- Los productos se archivan (status ARCHIVED), no se borran.

## Índices
- Uno por cada patrón de consulta real:
  - Product: `(status, sortOrder)` y `(categoryId, status)`.
  - ProductImage: `(productId, sortOrder)`.
  - Lead: `(dedupeHash, createdAt)` para buscar duplicados, `(notificationStatus, notificationNextAt)` para el worker, y `(status, createdAt)` y `(phone)` para `scripts/leads.ts` (filtros y retiro del consentimiento comercial por teléfono).
- **Un índice acelera la búsqueda de duplicados, pero no impide que se creen.** Eso lo garantiza la transacción de la sección siguiente. Un índice `(phone, createdAt)` tampoco basta.
- No agregues índices "por si acaso".

## Restricciones CHECK
- Prisma no las expresa en el schema. Se agregan a mano en el SQL de la migración (por ejemplo, `sortOrder >= 0`, slug con formato válido, `cardinality(materials) > 0` y `notificationAttempts BETWEEN 0 AND 5`). Anótalas en un comentario del schema.

## Duplicados de cotizaciones (atómico)
- Ventana de **30 minutos** (decidida) sobre `dedupeHash`: SHA-256 del teléfono normalizado + producto o servicio + mensaje normalizado + el valor de `marketingConsent`, calculado en el servidor. Así, un reenvío que sí marca la casilla comercial no se descarta como duplicado.
- Una restricción única no sirve: no puede expresar "en los últimos 30 minutos".
- En una **transacción interactiva** de Prisma:
  1. `SELECT pg_advisory_xact_lock(hashtextextended(${dedupeHash}, 0))` con `$queryRaw` en plantilla etiquetada. Las peticiones con la misma huella esperan su turno; el bloqueo se libera solo al terminar la transacción.
  2. Buscar un lead con ese `dedupeHash` y `createdAt > now() - interval '30 minutes'`.
  3. Si no existe, insertar con `notificationStatus = PENDING` y `notificationNextAt = now()`. Si existe, no insertar.
- Funciona con un pooler en modo transacción, porque el bloqueo es de transacción. No requiere permisos especiales.

## Reclamo de notificaciones (atómico)
Una sola sentencia, con `$queryRaw` en plantilla etiquetada (`claimLeads`, en `src/worker/notifications.ts`). Dos workers nunca toman el mismo lead. Los valores entre `${}` son parámetros: el bloqueo en segundos (aprobado: 5 minutos), el tope de intentos (5) y el tamaño del lote (aprobado: 10).
```sql
UPDATE "Lead"
SET "notificationStatus" = 'SENDING',
    "notificationLockedUntil" = now() + make_interval(secs => ${lockSeconds}),
    "notificationAttempts" = "notificationAttempts" + 1,
    "updatedAt" = now()
WHERE id IN (
  SELECT id FROM "Lead"
  WHERE "notificationAttempts" < ${maxAttempts}
    AND (("notificationStatus" = 'PENDING' AND "notificationNextAt" <= now())
      OR ("notificationStatus" = 'SENDING' AND "notificationLockedUntil" < now()))
  ORDER BY "notificationNextAt"
  LIMIT ${batchSize}
  FOR UPDATE SKIP LOCKED
)
RETURNING id, "notificationAttempts" AS attempts;
```
- Como es SQL directo, Prisma no pone `updatedAt`: la sentencia lo pone con `"updatedAt" = now()`.
- **Por qué `"notificationAttempts" < 5` (corrección de la v3.2):** la versión anterior no lo tenía. Si un worker caía durante el quinto intento, reclamar ese aviso otra vez sumaba un sexto y el CHECK (`"notificationAttempts" BETWEEN 0 AND 5`) hacía fallar **todo** el UPDATE, o sea todo el lote.
- **Cierre previo de esos casos (`failExhaustedLocks`):** antes de cada reclamo, una segunda sentencia pasa a `FAILED` los avisos en `SENDING` con el bloqueo vencido y 5 intentos, con `"notificationLastError" = 'WORKER_STOPPED_AT_LAST_ATTEMPT'`.
- **Cierre del envío:** `UPDATE` con `WHERE id`, `"notificationStatus" = 'SENDING'` y `"notificationAttempts"` igual al intento reclamado. Así un worker lento, cuyo bloqueo venció y otro reclamó, no pisa el estado del nuevo.
- **Las esperas del reintento** (1, 5, 15 y 60 minutos tras los fallos 1 a 4) las calcula el worker y escribe en `"notificationNextAt"`; el quinto fallo pasa a `FAILED`.

## Roles y permisos (mínimo privilegio)
- **Dos usuarios** (decididos):
  - **Administración** (dueño del esquema): migraciones, `scripts/load-catalog.ts` y `scripts/leads.ts`. Solo desde el PC del propietario. Su conexión nunca está en el servidor.
  - **Usuario de la API** *(propuesto: `funtec_app`)*: la API y el worker.
- **Permisos del usuario de la API**, por columna cuando se puede:
  ```sql
  REVOKE ALL ON SCHEMA public FROM PUBLIC;
  GRANT USAGE ON SCHEMA public TO funtec_app;
  GRANT SELECT ON "Category", "Product", "ProductImage", "Service", "GalleryItem" TO funtec_app;
  GRANT INSERT (<columnas que escribe la API>) ON "Lead" TO funtec_app;
  GRANT SELECT (<columnas que leen la API y el worker>) ON "Lead" TO funtec_app;
  GRANT UPDATE ("notificationStatus", "notificationAttempts", "notificationNextAt",
                "notificationLockedUntil", "notificationLastError", "notifiedAt", "updatedAt")
    ON "Lead" TO funtec_app;
  ```
  - **Por qué `updatedAt`:** con `@updatedAt`, Prisma incluye `updatedAt` en cada `UPDATE` y en cada `INSERT`. Sin permiso sobre esa columna, actualizar la notificación falla. Es el único permiso extra necesario: **nunca se da `UPDATE` sobre toda la tabla** para resolver un error puntual.
  - `SELECT ... FOR UPDATE` del reclamo necesita `UPDATE` sobre alguna columna de la tabla; los permisos de arriba lo cubren.
  - Las columnas exactas de `INSERT` y `SELECT` se ajustan con la prueba de permisos: si Prisma envía una columna no prevista, se agrega solo esa.
  - El usuario de la API no tiene `DELETE` en nada, ni `UPDATE` en `status`, `contactedAt`, las columnas de consentimiento ni el catálogo, ni acceso a `_prisma_migrations`. Los consentimientos se escriben una sola vez, al insertar.
  - Marcar como contactada y registrar el retiro del consentimiento comercial los hace `scripts/leads.ts` con el usuario de administración.
- **`ALTER DEFAULT PRIVILEGES`: no se usa para dar permisos al usuario de la API**, porque le daría acceso automático a todas las tablas futuras, más de lo necesario. En su lugar:
  - Cada migración que crea una tabla incluye sus `GRANT` explícitos.
  - Una prueba compara los permisos reales (`information_schema.role_table_grants` y `information_schema.column_privileges`) con la lista esperada. Una tabla nueva sin su permiso, o con uno de más, hace fallar la prueba.
  - Por defecto, PostgreSQL no da permisos sobre tablas nuevas a `PUBLIC`, y el `REVOKE` del esquema le quita la creación de objetos.
- Los usuarios se crean a mano una vez en cada base, sin contraseñas en el repo. En local los crea un script de inicio del `docker-compose.yml` *(propuesto)*. Como los usuarios son de todo el servidor, la base sombra de `migrate dev` los ve si está en el mismo servidor.

## Migraciones
1. `npx prisma migrate dev --create-only --name <cambio>`.
2. Editar el SQL: agregar CHECK y `GRANT`.
3. Leer el SQL completo antes de aplicarlo.
4. `npx prisma migrate dev`, luego `npx prisma generate` y las pruebas de integración y de permisos.
5. Commit de la migración.
- **Producción:** copia de seguridad, `npx prisma migrate deploy` con la conexión de administración desde el PC del propietario (nunca al arrancar la API) y una prueba de humo.
- Prisma no tiene migraciones hacia atrás: si una falla en producción, se corrige con una migración nueva o se restaura la copia.
- **Nunca** edites una migración ya aplicada. Nunca uses `db push` fuera de un prototipo local.

## Copias de seguridad y restauración
- Copias automáticas del proveedor y, si lo ofrece, restauración a un punto en el tiempo. Se elige con el hosting en la fase 9.
- **Copia manual** (`pg_dump -Fc`) antes de cada migración en producción y de cada carga del catálogo.
- Las copias se guardan cifradas y **fuera del repo** (es público).
- **Restauración probada** antes del lanzamiento y después periódicamente: `pg_restore` en una base local, prueba de permisos y conteo de registros.
- Las copias contienen datos personales: el plazo de conservación de las cotizaciones también define cuánto se guardan.

## Consultas
- `select` explícito en endpoints públicos: nunca devuelvas campos internos.
- Paginación con `skip`/`take` más un `count` en `$transaction([...])`.
- Varias escrituras que deben ir juntas van en `prisma.$transaction`.
- `$queryRaw` solo con plantilla etiquetada. Nunca `$queryRawUnsafe` con datos externos.

## Seeds y catálogo
- `prisma/seed.ts` *(propuesto)* solo para la base local y la de pruebas: datos de ejemplo idempotentes con `upsert` por slug. **Nunca se corre en producción.**
- En Prisma 7 el seed se configura en `prisma.config.ts` y no corre solo: `npx prisma db seed`.
- El catálogo real entra con `scripts/load-catalog.ts`, y las cotizaciones se consultan con `scripts/leads.ts`. Ambos usan la conexión de administración, **separada** de la de la API.
- Seeds y datos de prueba siempre con datos ficticios: el repositorio es público.

## Pendiente de aprobación
1. **Proveedor de la base y de las copias** (automáticas y a un punto en el tiempo): se decide con el hosting en la fase 9.
2. **Frecuencia de la prueba de restauración** después del lanzamiento.
3. **Plazo de conservación** de las cotizaciones y de las copias que las contienen (web-security-review).
4. **Usuario aparte para el worker** (opcional): hoy comparte el usuario de la API.

## Antes de cerrar un cambio de base de datos
- [ ] Llaves foráneas con su `onDelete` correcto.
- [ ] Índices justificados y CHECK en el SQL si aplican.
- [ ] `GRANT` de la tabla nueva en la migración y prueba de permisos pasando.
- [ ] Migración revisada y aplicada en local; `prisma generate` corrido; seed sin duplicados.
- [ ] Pruebas de integración de webapp-testing pasando.
