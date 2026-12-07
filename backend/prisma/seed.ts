// Datos de EJEMPLO para la base local. Todo es ficticio: no son productos, textos ni fotos reales.
// Idempotente (upsert por slug). NUNCA se corre contra producción: el script se niega.
// Uso: npm run db:seed   (con la conexión de administración, funtec_admin)
import { createPrismaClient } from '../src/lib/prisma.js';

const url = process.env['ADMIN_DATABASE_URL'];
if (!url) {
  console.error('Falta ADMIN_DATABASE_URL (backend/.env.admin).');
  process.exit(1);
}
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)) {
  console.error('El seed solo corre contra una base local. Abortado.');
  process.exit(1);
}

const prisma = createPrismaClient(url);

const placeholderImage = (n: number) => ({ publicId: `ejemplo/imagen-${n}`, width: 1200, height: 900 });

async function main() {
  const bumpers = await prisma.category.upsert({
    where: { slug: 'bumpers' },
    update: {},
    create: { slug: 'bumpers', name: 'Bumpers', description: 'Categoría de ejemplo.', sortOrder: 1, status: 'PUBLISHED' },
  });
  const tanques = await prisma.category.upsert({
    where: { slug: 'tanques' },
    update: {},
    create: { slug: 'tanques', name: 'Tanques', description: 'Categoría de ejemplo.', sortOrder: 2, status: 'PUBLISHED' },
  });

  const products = [
    {
      slug: 'producto-ejemplo-1',
      name: 'Producto de ejemplo 1',
      seoTitle: 'Producto de ejemplo 1 en acero inoxidable',
      metaDescription: 'Texto de ejemplo para la descripción de un producto fabricado en acero inoxidable.',
      summary: 'Resumen de ejemplo de un producto en acero inoxidable.',
      description: 'Descripción de ejemplo. No es un producto real.',
      categoryId: bumpers.id,
      materials: ['STAINLESS_STEEL' as const],
      status: 'PUBLISHED' as const,
      sortOrder: 1,
      image: placeholderImage(1),
    },
    {
      slug: 'producto-ejemplo-2',
      name: 'Producto de ejemplo 2',
      seoTitle: 'Producto de ejemplo 2 en acero inoxidable',
      metaDescription: 'Texto de ejemplo para la descripción de otro producto fabricado en acero inoxidable.',
      summary: 'Resumen de ejemplo de otro producto en acero inoxidable.',
      description: 'Descripción de ejemplo. No es un producto real.',
      categoryId: tanques.id,
      materials: ['STAINLESS_STEEL' as const],
      status: 'PUBLISHED' as const,
      sortOrder: 2,
      image: placeholderImage(2),
    },
    {
      // Material que NO es inoxidable: la web no debe atribuirle "acero inoxidable".
      slug: 'producto-ejemplo-3',
      name: 'Producto de ejemplo 3',
      seoTitle: 'Producto de ejemplo 3',
      metaDescription: 'Texto de ejemplo para la descripción de un producto fabricado en otro material.',
      summary: 'Resumen de ejemplo de un producto en otro material.',
      description: 'Descripción de ejemplo. No es un producto real.',
      categoryId: bumpers.id,
      materials: ['PAINTED_IRON' as const],
      status: 'PUBLISHED' as const,
      sortOrder: 3,
      image: placeholderImage(3),
    },
    {
      // Borrador: las lecturas públicas no deben devolverlo.
      slug: 'producto-ejemplo-borrador',
      name: 'Producto de ejemplo en borrador',
      seoTitle: 'Producto de ejemplo en borrador',
      metaDescription: 'Texto de ejemplo para un producto que todavía no se publica.',
      summary: 'Resumen de ejemplo de un borrador.',
      description: 'Descripción de ejemplo. No es un producto real.',
      categoryId: tanques.id,
      materials: ['STAINLESS_STEEL' as const],
      status: 'DRAFT' as const,
      sortOrder: 4,
      image: placeholderImage(4),
    },
  ];

  let firstProductId = '';
  for (const { image, ...data } of products) {
    const product = await prisma.product.upsert({ where: { slug: data.slug }, update: data, create: data });
    firstProductId ||= product.id;
    await prisma.$transaction([
      prisma.productImage.deleteMany({ where: { productId: product.id } }),
      prisma.productImage.create({
        data: { productId: product.id, ...image, alt: `Imagen de ejemplo de ${data.name}`, sortOrder: 1 },
      }),
    ]);
  }

  const service = {
    name: 'Servicio de ejemplo',
    seoTitle: 'Servicio de ejemplo',
    metaDescription: 'Texto de ejemplo para la descripción de un servicio.',
    summary: 'Resumen de ejemplo de un servicio.',
    description: 'Descripción de ejemplo. No es un servicio real.',
    status: 'PUBLISHED' as const,
    sortOrder: 1,
  };
  await prisma.service.upsert({
    where: { slug: 'servicio-ejemplo' },
    update: service,
    create: { slug: 'servicio-ejemplo', ...service },
  });

  await prisma.$transaction([
    prisma.galleryItem.deleteMany({ where: { publicId: 'ejemplo/galeria-1' } }),
    prisma.galleryItem.create({
      data: {
        productId: firstProductId,
        publicId: 'ejemplo/galeria-1',
        width: 1200,
        height: 900,
        alt: 'Imagen de galería de ejemplo',
        status: 'PUBLISHED',
        sortOrder: 1,
      },
    }),
  ]);

  console.log('Seed de ejemplo aplicado: 2 categorías, 4 productos, 1 servicio y 1 imagen de galería.');
}

main()
  .catch((error: unknown) => {
    console.error('El seed falló:', error instanceof Error ? error.message : 'error desconocido');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
