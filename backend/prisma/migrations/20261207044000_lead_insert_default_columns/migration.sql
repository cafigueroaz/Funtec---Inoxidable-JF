-- Permisos de INSERT que Prisma necesita en Lead (hallazgo de test/db/permissions.test.ts).
--
-- Al crear un registro, Prisma envía TODAS las columnas que tienen valor por defecto, aunque la API
-- no las pida. Sin este permiso, "prisma.lead.create" falla con "permission denied for table Lead".
-- Los tres valores por defecto son los de schema.prisma (PENDING, PENDING y 0); el código de la API
-- nunca los cambia al insertar.
--
-- Sigue sin poder ACTUALIZAR "status" (solo scripts/leads.ts, con la conexión de administración),
-- ni leerlo: este permiso es únicamente de INSERT.
GRANT INSERT ("status", "notificationStatus", "notificationAttempts") ON "Lead" TO funtec_app;
