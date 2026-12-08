import { describe, expect, it } from 'vitest';
import { ImageError, MAX_IMAGE_BYTES, readImageInfo } from '../../scripts/lib/image-info.js';
import { makePng } from './helpers.js';

function jpeg(width: number, height: number): Buffer {
  // SOI, un segmento APP0 de relleno, SOF0 con las medidas y EOI.
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sof = Buffer.alloc(19);
  sof.set([0xff, 0xc0, 0x00, 0x11, 0x08]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])]);
}

function webp(kind: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): Buffer {
  const body = Buffer.alloc(40);
  if (kind === 'VP8 ') {
    body.set([0x00, 0x00, 0x00, 0x9d, 0x01, 0x2a], 0);
    body.writeUInt16LE(width, 6);
    body.writeUInt16LE(height, 8);
  } else if (kind === 'VP8L') {
    body[0] = 0x2f;
    body.writeUInt32LE((width - 1) | ((height - 1) << 14), 1);
  } else {
    body.writeUIntLE(width - 1, 4, 3);
    body.writeUIntLE(height - 1, 7, 3);
  }
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.write(kind, 0, 'ascii');
  chunkHeader.writeUInt32LE(body.length, 4);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(4 + chunkHeader.length + body.length, 4);
  riff.write('WEBP', 8, 'ascii');
  return Buffer.concat([riff, chunkHeader, body]);
}

describe('readImageInfo', () => {
  it('lee un PNG', () => {
    expect(readImageInfo(makePng(1200, 900))).toEqual({ format: 'png', width: 1200, height: 900 });
  });

  it('lee un JPG por su cabecera de medidas', () => {
    expect(readImageInfo(jpeg(800, 600))).toEqual({ format: 'jpeg', width: 800, height: 600 });
  });

  it.each([
    ['VP8 ', 640, 480],
    ['VP8L', 1024, 768],
    ['VP8X', 1920, 1080],
  ] as const)('lee un WebP %s', (kind, width, height) => {
    expect(readImageInfo(webp(kind, width, height))).toEqual({ format: 'webp', width, height });
  });

  it('rechaza lo que no es una imagen', () => {
    expect(() => readImageInfo(Buffer.from('esto es texto'))).toThrow(ImageError);
    expect(() => readImageInfo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toThrow(/JPG, PNG ni WebP/);
    expect(() => readImageInfo(Buffer.alloc(0))).toThrow(ImageError);
  });

  it('rechaza archivos dañados o cortados sin lanzar errores raros', () => {
    expect(() => readImageInfo(makePng().subarray(0, 14))).toThrow(ImageError);
    expect(() => readImageInfo(jpeg(10, 10).subarray(0, 12))).toThrow(ImageError);
    expect(() => readImageInfo(webp('VP8 ', 10, 10).subarray(0, 20))).toThrow(ImageError);
  });

  it('rechaza imágenes demasiado pesadas o demasiado grandes', () => {
    expect(() => readImageInfo(Buffer.alloc(MAX_IMAGE_BYTES + 1))).toThrow(/MB/);
    expect(() => readImageInfo(makePng(13_000, 10))).toThrow(/demasiado grande/);
  });
});
