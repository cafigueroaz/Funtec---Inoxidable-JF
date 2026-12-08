import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadCatalog } from '../../scripts/lib/catalog-load.js';
import { EXAMPLE_DIR, EXAMPLE_IMAGES, makePng, minimalFiles, tempCatalog, type TempCatalog } from './helpers.js';

const temps: TempCatalog[] = [];
afterEach(async () => {
  while (temps.length) await temps.pop()!.cleanup();
});

async function load(files: Parameters<typeof tempCatalog>[0], images: Record<string, Buffer> = { 'uno.png': makePng(120, 90, 1) }) {
  const temp = await tempCatalog(files, images);
  temps.push(temp);
  return loadCatalog({ dir: temp.dir, imagesDir: temp.images });
}
const errorsOf = (result: Awaited<ReturnType<typeof load>>) => (result.ok ? [] : result.errors);

describe('loadCatalog', () => {
  it('el catálogo de ejemplo es válido y calcula public_id deterministas', async () => {
    const result = await loadCatalog({ dir: EXAMPLE_DIR, imagesDir: EXAMPLE_IMAGES });
    expect(errorsOf(result)).toEqual([]);
    if (!result.ok) return;
    expect(result.catalog.products).toHaveLength(4);
    const first = result.catalog.products[0]!.images[0]!;
    expect(first).toMatchObject({ width: 1200, height: 900, sortOrder: 0 });
    expect(first.publicId).toBe(`funtec/producto-ejemplo-1/${first.hash}`);
    expect(first.hash).toMatch(/^[0-9a-f]{20}$/);
    // Leer dos veces da el mismo nombre: volver a correr el script no duplica imágenes.
    const again = await loadCatalog({ dir: EXAMPLE_DIR, imagesDir: EXAMPLE_IMAGES });
    expect(again.ok && again.catalog.products[0]!.images[0]!.publicId).toBe(first.publicId);
    const galleryNew = result.catalog.gallery.find((item) => item.image);
    expect(galleryNew?.publicId).toBe(`funtec/gallery/${galleryNew?.image?.hash}`);
  });

  it('un catálogo mínimo válido pasa', async () => {
    expect(errorsOf(await load(minimalFiles()))).toEqual([]);
  });

  it('un archivo que falta, vacío o con JSON roto detiene todo y los nombra', async () => {
    const temp = await tempCatalog(minimalFiles(), { 'uno.png': makePng() });
    temps.push(temp);
    await writeFile(path.join(temp.dir, 'services.json'), '   ');
    await writeFile(path.join(temp.dir, 'gallery.json'), '[{"alt": ');
    const result = await loadCatalog({ dir: temp.dir, imagesDir: temp.images });
    expect(result.ok).toBe(false);
    const text = errorsOf(result).join('\n');
    expect(text).toContain('services.json: el archivo está vacío');
    expect(text).toContain('gallery.json: no es JSON válido');

    const { categories, services, products } = minimalFiles();
    expect(errorsOf(await load({ categories, services, products }))).toEqual(['gallery.json: no existe en ' + (temps.at(-1)!.dir)]);
  });

  it('todas las listas vacías es un catálogo vacío y se rechaza', async () => {
    const result = await load({ categories: [], services: [], products: [], gallery: [] });
    expect(errorsOf(result)).toEqual(['El catálogo está vacío: los cuatro archivos son listas vacías.']);
  });

  it('rechaza campos desconocidos, textos largos y estados inválidos, indicando archivo, elemento y campo', async () => {
    const files = minimalFiles();
    const product = files.products[0]! as Record<string, unknown>;
    product['precio'] = 1000;
    product['seoTitle'] = 'x'.repeat(71);
    product['status'] = 'ACTIVO';
    const text = errorsOf(await load(files)).join('\n');
    expect(text).toMatch(/products\.json › elemento 1 \(producto-uno\)/);
    expect(text).toMatch(/precio/);
    expect(text).toMatch(/seoTitle: máximo 70 caracteres/);
    expect(text).toMatch(/status: debe ser DRAFT, PUBLISHED o ARCHIVED/);
  });

  it('rechaza slugs con tildes o mayúsculas', async () => {
    const files = minimalFiles();
    files.categories.push({ slug: 'Cañería', name: 'x', status: 'DRAFT', sortOrder: 0 });
    expect(errorsOf(await load(files)).join(' | ')).toContain('categories.json › elemento 2 (Cañería) › slug');
  });

  it('rechaza slugs repetidos', async () => {
    const files = minimalFiles();
    files.categories.push({ slug: 'bumpers', name: 'repetida', status: 'DRAFT', sortOrder: 0 });
    expect(errorsOf(await load(files)).join(' | ')).toContain('el slug "bumpers" está repetido');
  });

  it('limpia el texto: recorta espacios y quita caracteres de control', async () => {
    const files = minimalFiles();
    files.categories[0]!.name = '  Bumpers\u200B  de   ejemplo ';
    const result = await load(files);
    expect(result.ok && result.catalog.categories[0]!.name).toBe('Bumpers de ejemplo');
  });

  it('el producto debe tener una categoría que exista', async () => {
    const files = minimalFiles();
    files.products[0]!.categorySlug = 'no-existe';
    expect(errorsOf(await load(files)).join('\n')).toContain('la categoría "no-existe" no está en categories.json');
  });

  it('un producto PUBLISHED necesita categoría PUBLISHED e imagen', async () => {
    const files = minimalFiles();
    files.categories[0]!.status = 'DRAFT';
    files.products[0]!.images = [];
    const text = errorsOf(await load(files)).join('\n');
    expect(text).toContain('está PUBLISHED pero su categoría "bumpers" no');
    expect(text).toContain('necesita al menos una imagen');
  });

  it('exige al menos un material y no acepta repetidos ni inventados', async () => {
    const none = minimalFiles();
    none.products[0]!.materials = [];
    expect(errorsOf(await load(none)).join('\n')).toContain('declara al menos un material');
    const bad = minimalFiles();
    bad.products[0]!.materials = ['STAINLESS_STEEL', 'STAINLESS_STEEL'];
    expect(errorsOf(await load(bad)).join('\n')).toContain('materiales repetidos');
    const invented = minimalFiles();
    invented.products[0]!.materials = ['ORO'];
    expect(errorsOf(await load(invented)).join('\n')).toContain('material no válido');
  });

  describe('regla de marca: nunca el grado del acero', () => {
    it.each([
      'Fabricado en acero inoxidable 304',
      'Acero inoxidable tipo 316L para uso pesado',
      'inox 430',
      'Material AISI 304',
      'SAE-316 con acabado espejo',
      'Lámina 304 inoxidable',
      'Acero 18/8',
      'stainless 316',
    ])('rechaza "%s"', async (text) => {
      const files = minimalFiles();
      files.products[0]!.summary = text;
      expect(errorsOf(await load(files)).join('\n')).toContain('no debe escribir el grado del acero');
    });

    it.each([
      'Fabricado en acero inoxidable de alta calidad',
      'Pieza de 304 mm de largo',
      'Ocho años de experiencia y 316 piezas entregadas',
      'Pulido espejo, soldadura TIG y acabado satinado',
    ])('acepta "%s"', async (text) => {
      const files = minimalFiles();
      files.products[0]!.summary = text;
      expect(errorsOf(await load(files))).toEqual([]);
    });

    it('también vigila el nombre, el alt de las imágenes y la descripción larga', async () => {
      const files = minimalFiles();
      files.products[0]!.name = 'Bumper en acero inoxidable 304';
      files.products[0]!.images[0]!.alt = 'Foto de acero 316L';
      files.products[0]!.description = 'Texto con AISI 430 adentro';
      const text = errorsOf(await load(files)).join('\n');
      expect(text).toMatch(/name: no debe escribir el grado/);
      expect(text).toMatch(/images\.0\.alt: no debe escribir el grado/);
      expect(text).toMatch(/description: no debe escribir el grado/);
    });
  });

  describe('imágenes', () => {
    it('una imagen que no existe se reporta con su producto', async () => {
      const text = errorsOf(await load(minimalFiles(), {})).join('\n');
      expect(text).toMatch(/products\.json › producto-uno › imagen 1 \(uno\.png\): no se pudo leer/);
    });

    it('un archivo que no es JPG, PNG ni WebP se rechaza aunque se llame .png', async () => {
      const text = errorsOf(await load(minimalFiles(), { 'uno.png': Buffer.from('no soy una imagen') })).join('\n');
      expect(text).toContain('no es un JPG, PNG ni WebP');
    });

    it('rutas que se salen de la carpeta de imágenes o con extensión no admitida', async () => {
      for (const file of ['../secreto.png', '/etc/passwd.png', 'C:/Windows/x.png', 'a\\b.png', 'foto.gif', 'foto.svg']) {
        const files = minimalFiles();
        files.products[0]!.images = [{ file, alt: 'x' }];
        expect(errorsOf(await load(files)), file).not.toEqual([]);
      }
    });

    it('la misma imagen dos veces en un producto se rechaza', async () => {
      const files = minimalFiles();
      files.products[0]!.images.push({ file: 'uno.png', alt: 'otra vez' });
      expect(errorsOf(await load(files)).join('\n')).toContain('la misma imagen aparece dos veces');
    });

    it('una imagen puede usarse en dos productos: cada uno tiene su propio public_id', async () => {
      const files = minimalFiles();
      files.products.push({ ...files.products[0]!, slug: 'producto-dos', name: 'Producto dos' });
      const result = await load(files);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const [a, b] = result.catalog.products;
      expect(a!.images[0]!.publicId).not.toBe(b!.images[0]!.publicId);
    });
  });

  describe('galería', () => {
    it('exige exactamente uno: file o publicId', async () => {
      const both = { ...minimalFiles(), gallery: [{ file: 'uno.png', publicId: 'x/y', width: 1, height: 1, alt: 'a', status: 'PUBLISHED' }] };
      expect(errorsOf(await load(both)).join('\n')).toContain('exactamente uno');
      const neither = { ...minimalFiles(), gallery: [{ alt: 'a', status: 'PUBLISHED' }] };
      expect(errorsOf(await load(neither)).join('\n')).toContain('exactamente uno');
    });

    it('con publicId hacen falta las medidas, y con file sobran', async () => {
      const noSize = { ...minimalFiles(), gallery: [{ publicId: 'x/y', alt: 'a', status: 'ARCHIVED' }] };
      expect(errorsOf(await load(noSize)).join('\n')).toContain('hacen falta "width" y "height"');
      const extra = { ...minimalFiles(), gallery: [{ file: 'uno.png', width: 5, height: 5, alt: 'a', status: 'DRAFT' }] };
      expect(errorsOf(await load(extra)).join('\n')).toContain('las medidas se leen de la imagen');
    });

    it('el producto de una foto debe estar en products.json', async () => {
      const files = { ...minimalFiles(), gallery: [{ file: 'uno.png', alt: 'a', productSlug: 'otro', status: 'DRAFT' }] };
      expect(errorsOf(await load(files)).join('\n')).toContain('el producto "otro" no está en products.json');
    });

    it('una foto nueva toma su public_id del contenido y una foto ya subida conserva el suyo', async () => {
      const files = {
        ...minimalFiles(),
        gallery: [
          { file: 'uno.png', alt: 'nueva', status: 'PUBLISHED' },
          { publicId: 'ejemplo/vieja', width: 800, height: 600, alt: 'vieja', status: 'ARCHIVED' },
        ],
      };
      const result = await load(files);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.catalog.gallery[0]!.publicId).toMatch(/^funtec\/gallery\/[0-9a-f]{20}$/);
      expect(result.catalog.gallery[0]!.image).toBeDefined();
      expect(result.catalog.gallery[1]).toMatchObject({ publicId: 'ejemplo/vieja', width: 800, height: 600, image: undefined });
    });
  });

  it('junta todos los problemas en una sola pasada', async () => {
    const files = minimalFiles();
    files.categories[0]!.name = '';
    files.services[0]!.summary = 'x'.repeat(301);
    files.products[0]!.categorySlug = 'no-existe';
    const errors = errorsOf(await load(files, {}));
    expect(errors.length).toBeGreaterThanOrEqual(2);
    expect(errors.join('\n')).toContain('categories.json');
    expect(errors.join('\n')).toContain('services.json');
  });
});
