# Catálogo de ejemplo

Todo es **ficticio**: no son productos, textos ni fotos reales. Sirve para probar `scripts/load-catalog.ts` y como molde para el catálogo real.

El catálogo real va en `backend/data/catalog/` (esa carpeta no se sube a GitHub) y sus fotos originales en una carpeta local fuera del repositorio, indicada con `CATALOG_IMAGES_DIR` en `backend/.env.admin`.

## Probar con los datos de ejemplo

Desde `backend/`, con PostgreSQL local encendido (`npm run db:up`):

```
npm run catalog:load -- --dry-run --dir data/catalog.example --images-dir data/catalog.example/images
```

`--dry-run` muestra qué cambiaría y no toca nada. Sin `--dry-run` pide confirmación y escribe; si hay fotos nuevas necesita las credenciales de Cloudinary en `.env.admin`, así que **para probar a fondo usa una base local y una cuenta de Cloudinary de pruebas**.

## Archivos

Cada archivo es una lista JSON. Los campos desconocidos y los textos demasiado largos se rechazan. **Si algo falla, no se cambia nada.**

- `categories.json`: `slug`, `name`, `description?`, `sortOrder`, `status`.
- `services.json`: `slug`, `name`, `seoTitle` (70), `metaDescription` (160), `summary` (300), `description`, `sortOrder`, `status`.
- `products.json`: lo de un servicio más `categorySlug`, `materials` (al menos uno de `STAINLESS_STEEL`, `PAINTED_IRON`, `ALUMINUM`, `OTHER`) e `images` (`file` relativo a la carpeta de fotos y `alt`; el orden de la lista es el orden en la web).
- `gallery.json`: foto nueva con `file`, o foto ya subida con `publicId`, `width` y `height` (sirve para archivarla). Ambas llevan `alt`, `productSlug?`, `sortOrder` y `status`.

`status` es `DRAFT`, `PUBLISHED` o `ARCHIVED`. Un producto `PUBLISHED` necesita su categoría `PUBLISHED` y al menos una imagen.

## Reglas que el script comprueba

- **Que algo falte en el archivo nunca lo archiva.** Si la base tiene algo que no está en el archivo, el script se detiene y lo lista. Para retirarlo, agrégalo con `"status": "ARCHIVED"`.
- **Nunca se escribe el grado del acero** (por ejemplo "acero inoxidable" seguido de un número): el script lo rechaza.
- Las fotos deben ser JPG, PNG o WebP de hasta 10 MB.
- Volver a correr el script no duplica nada: el nombre de cada foto en Cloudinary sale del contenido del archivo.
- Las fotos que dejan de usarse **no se borran** de inmediato: se anotan en un manifiesto fuera del repositorio y se borran después de desplegar el frontend con `npm run catalog:load -- --cleanup-unused`.
