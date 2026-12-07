-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "Material" AS ENUM ('STAINLESS_STEEL', 'PAINTED_IRON', 'ALUMINUM', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('PENDING', 'CONTACTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(300),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "seoTitle" VARCHAR(70) NOT NULL,
    "metaDescription" VARCHAR(160) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "description" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "materials" "Material"[],
    "status" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductImage" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "publicId" VARCHAR(200) NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "alt" VARCHAR(160) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "seoTitle" VARCHAR(70) NOT NULL,
    "metaDescription" VARCHAR(160) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GalleryItem" (
    "id" TEXT NOT NULL,
    "productId" TEXT,
    "publicId" VARCHAR(200) NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "alt" VARCHAR(160) NOT NULL,
    "status" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GalleryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "email" VARCHAR(254),
    "vehicleBrand" VARCHAR(60),
    "vehicleModel" VARCHAR(60),
    "productId" TEXT,
    "serviceId" TEXT,
    "message" VARCHAR(2000) NOT NULL,
    "consentAt" TIMESTAMPTZ(3) NOT NULL,
    "policyVersion" VARCHAR(40) NOT NULL,
    "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
    "marketingConsentAt" TIMESTAMPTZ(3),
    "marketingPolicyVersion" VARCHAR(40),
    "marketingConsentWithdrawnAt" TIMESTAMPTZ(3),
    "dedupeHash" VARCHAR(64) NOT NULL,
    "status" "LeadStatus" NOT NULL DEFAULT 'PENDING',
    "contactedAt" TIMESTAMPTZ(3),
    "notificationStatus" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "notificationAttempts" INTEGER NOT NULL DEFAULT 0,
    "notificationNextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notificationLockedUntil" TIMESTAMPTZ(3),
    "notificationLastError" VARCHAR(200),
    "notifiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");

-- CreateIndex
CREATE INDEX "Product_status_sortOrder_idx" ON "Product"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "Product_categoryId_status_idx" ON "Product"("categoryId", "status");

-- CreateIndex
CREATE INDEX "ProductImage_productId_sortOrder_idx" ON "ProductImage"("productId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");

-- CreateIndex
CREATE INDEX "Lead_dedupeHash_createdAt_idx" ON "Lead"("dedupeHash", "createdAt");

-- CreateIndex
CREATE INDEX "Lead_notificationStatus_notificationNextAt_idx" ON "Lead"("notificationStatus", "notificationNextAt");

-- CreateIndex
CREATE INDEX "Lead_status_createdAt_idx" ON "Lead"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Lead_phone_idx" ON "Lead"("phone");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryItem" ADD CONSTRAINT "GalleryItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- A PARTIR DE AQUÍ: SQL escrito a mano (Prisma no lo expresa en schema.prisma).
-- ─────────────────────────────────────────────────────────────────────────────

-- CHECK: orden no negativo
ALTER TABLE "Category" ADD CONSTRAINT "Category_sortOrder_check" CHECK ("sortOrder" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_sortOrder_check" CHECK ("sortOrder" >= 0);
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_sortOrder_check" CHECK ("sortOrder" >= 0);
ALTER TABLE "Service" ADD CONSTRAINT "Service_sortOrder_check" CHECK ("sortOrder" >= 0);
ALTER TABLE "GalleryItem" ADD CONSTRAINT "GalleryItem_sortOrder_check" CHECK ("sortOrder" >= 0);

-- CHECK: slug en minúscula, con guiones y sin tildes
ALTER TABLE "Category" ADD CONSTRAINT "Category_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "Product" ADD CONSTRAINT "Product_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "Service" ADD CONSTRAINT "Service_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- CHECK: un producto declara al menos un material (COALESCE: un NULL no debe pasar)
ALTER TABLE "Product" ADD CONSTRAINT "Product_materials_check" CHECK (COALESCE(cardinality("materials"), 0) > 0);

-- CHECK: medidas de imagen positivas
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_size_check" CHECK ("width" > 0 AND "height" > 0);
ALTER TABLE "GalleryItem" ADD CONSTRAINT "GalleryItem_size_check" CHECK ("width" > 0 AND "height" > 0);

-- CHECK: intentos de notificación entre 0 y 5
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_notificationAttempts_check" CHECK ("notificationAttempts" BETWEEN 0 AND 5);

-- CHECK: consentimiento comercial coherente (fecha y versión existen si y solo si es true)
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_marketingConsent_check" CHECK (
  ("marketingConsent" AND "marketingConsentAt" IS NOT NULL AND "marketingPolicyVersion" IS NOT NULL)
  OR
  (NOT "marketingConsent" AND "marketingConsentAt" IS NULL AND "marketingPolicyVersion" IS NULL)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Permisos del usuario de la API (funtec_app): mínimo privilegio, por columna.
-- El rol lo crea db/init/01-init.sh (de todo el servidor, no de esta base).
-- Sin ALTER DEFAULT PRIVILEGES: cada tabla nueva trae sus GRANT en su migración.
-- Los permisos reales se comparan con esta lista en test/db/permissions.test.ts.
-- ─────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO funtec_app;

-- Catálogo: solo lectura
GRANT SELECT ON "Category", "Product", "ProductImage", "Service", "GalleryItem" TO funtec_app;

-- Lead: la API inserta lo que recibe y el servidor calcula
GRANT INSERT (
  "id", "name", "phone", "email", "vehicleBrand", "vehicleModel", "productId", "serviceId", "message",
  "consentAt", "policyVersion", "marketingConsent", "marketingConsentAt", "marketingPolicyVersion",
  "dedupeHash", "notificationNextAt", "createdAt", "updatedAt"
) ON "Lead" TO funtec_app;

-- Lead: lo que leen la API (duplicados) y el worker (armar el aviso). No lee consentimientos,
-- estado, ni fechas de contacto o retiro: eso es de scripts/leads.ts (administración).
GRANT SELECT (
  "id", "name", "phone", "email", "vehicleBrand", "vehicleModel", "productId", "serviceId", "message",
  "marketingConsent", "dedupeHash", "notificationStatus", "notificationAttempts", "notificationNextAt",
  "notificationLockedUntil", "notificationLastError", "notifiedAt", "createdAt", "updatedAt"
) ON "Lead" TO funtec_app;

-- Lead: el worker solo actualiza las columnas de notificación y updatedAt (que Prisma escribe en cada UPDATE)
GRANT UPDATE (
  "notificationStatus", "notificationAttempts", "notificationNextAt", "notificationLockedUntil",
  "notificationLastError", "notifiedAt", "updatedAt"
) ON "Lead" TO funtec_app;
