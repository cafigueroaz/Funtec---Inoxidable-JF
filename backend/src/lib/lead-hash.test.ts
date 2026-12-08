import { describe, expect, it } from 'vitest';
import { computeDedupeHash, type DedupeInput } from './lead-hash.js';

const base: DedupeInput = {
  phone: '+573001234567',
  target: { kind: 'product', id: 'prod-1' },
  message: 'Quiero un bumper',
  marketingConsent: false,
};

describe('computeDedupeHash', () => {
  it('es un SHA-256 en hexadecimal (64 caracteres)', () => {
    expect(computeDedupeHash(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('es estable para la misma entrada', () => {
    expect(computeDedupeHash({ ...base })).toBe(computeDedupeHash(base));
  });

  it('ignora mayúsculas y espacios del mensaje', () => {
    expect(computeDedupeHash({ ...base, message: '  quiero   UN bumper ' })).toBe(computeDedupeHash(base));
  });

  it.each([
    ['otro teléfono', { phone: '+573001234568' }],
    ['otro producto', { target: { kind: 'product', id: 'prod-2' } }],
    ['un servicio con el mismo id', { target: { kind: 'service', id: 'prod-1' } }],
    ['sin producto ni servicio', { target: null }],
    ['otro mensaje', { message: 'Quiero dos bumpers' }],
    ['la casilla comercial marcada', { marketingConsent: true }],
  ] as [string, Partial<DedupeInput>][])('cambia con %s', (_name, change) => {
    expect(computeDedupeHash({ ...base, ...change })).not.toBe(computeDedupeHash(base));
  });
});
