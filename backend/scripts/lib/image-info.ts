// Formato y medidas de una imagen leídas del propio archivo (JPG, PNG o WebP), sin librerías.
// Sirven para validar antes de subir y para guardar width y height en la base sin depender de Cloudinary.

export type ImageInfo = { format: 'jpeg' | 'png' | 'webp'; width: number; height: number };

export class ImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageError';
  }
}

/** Tamaño máximo razonable de una foto para la web. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Lado máximo razonable en píxeles. */
export const MAX_IMAGE_SIDE = 12_000;

function checkSize(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new ImageError('las medidas de la imagen no son válidas');
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
    throw new ImageError(`la imagen es demasiado grande (${width}x${height}; máximo ${MAX_IMAGE_SIDE} px por lado)`);
  }
}

function readPng(buffer: Buffer): ImageInfo {
  // Firma de 8 bytes, luego el trozo IHDR: longitud (4), "IHDR" (4), ancho (4) y alto (4).
  if (buffer.length < 24 || buffer.toString('ascii', 12, 16) !== 'IHDR') throw new ImageError('PNG dañado');
  return { format: 'png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function readJpeg(buffer: Buffer): ImageInfo {
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) throw new ImageError('JPG dañado');
    let marker = buffer[offset + 1]!;
    while (marker === 0xff) marker = buffer[++offset + 1]!; // relleno
    offset += 2;
    // Marcadores sin longitud.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break; // fin de imagen o inicio de datos: no apareció la cabecera
    const length = buffer.readUInt16BE(offset);
    const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrameHeader) {
      return { format: 'jpeg', height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) };
    }
    offset += length;
  }
  throw new ImageError('JPG dañado: no se encontró su cabecera de medidas');
}

function readWebp(buffer: Buffer): ImageInfo {
  if (buffer.length < 30) throw new ImageError('WebP dañado');
  const kind = buffer.toString('ascii', 12, 16);
  if (kind === 'VP8 ') {
    // Lossy: tras la etiqueta de fotograma (3 bytes) y el código de inicio 9d 01 2a, ancho y alto de 14 bits.
    if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) throw new ImageError('WebP dañado');
    return { format: 'webp', width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  if (kind === 'VP8L') {
    if (buffer[20] !== 0x2f) throw new ImageError('WebP dañado');
    const bits = buffer.readUInt32LE(21);
    return { format: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (kind === 'VP8X') {
    return { format: 'webp', width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
  }
  throw new ImageError('WebP no reconocido');
}

/** Lee formato y medidas, o lanza ImageError si no es un JPG, PNG o WebP válido. */
export function readImageInfo(buffer: Buffer): ImageInfo {
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new ImageError(`pesa ${(buffer.length / 1024 / 1024).toFixed(1)} MB (máximo ${MAX_IMAGE_BYTES / 1024 / 1024} MB)`);
  }
  let info: ImageInfo;
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    info = readPng(buffer);
  } else if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    info = readJpeg(buffer);
  } else if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    info = readWebp(buffer);
  } else {
    throw new ImageError('no es un JPG, PNG ni WebP');
  }
  checkSize(info.width, info.height);
  return info;
}
