import { describe, expect, it } from 'vitest';
import { normalizeColombianPhone } from './phone.js';

describe('normalizeColombianPhone', () => {
  it.each([
    ['3001234567', '+573001234567'],
    ['300 123 4567', '+573001234567'],
    ['300-123-4567', '+573001234567'],
    ['+57 300 123 4567', '+573001234567'],
    ['57 300 123 4567', '+573001234567'],
    ['573001234567', '+573001234567'],
    ['+573001234567', '+573001234567'],
    ['3106480288', '+573106480288'],
    // Fijos: 60 + 8 dígitos (601 Bogotá, 604 Medellín…), con o sin prefijo.
    ['6012345678', '+576012345678'],
    ['601 234 5678', '+576012345678'],
    ['+57 601 234 5678', '+576012345678'],
    ['604-234-5678', '+576042345678'],
  ])('acepta %j y lo normaliza a %j', (input, expected) => {
    expect(normalizeColombianPhone(input)).toBe(expected);
  });

  it.each([
    '',
    'abc',
    '300123456', // 9 dígitos
    '30012345678', // 11 dígitos sin prefijo
    '2001234567', // no empieza por 3 ni por 60
    '5001234567',
    '601234567', // fijo con 7 dígitos
    '+3001234567', // + sin 57
    '0573001234567',
    '++573001234567',
    '300 123 456a',
    '+58 300 123 4567', // otro país
    '(601) 234 5678', // paréntesis no aceptados
    '300.123.4567', // puntos no aceptados
  ])('rechaza %j', (input) => {
    expect(normalizeColombianPhone(input)).toBeNull();
  });
});
