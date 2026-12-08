import { describe, expect, it } from 'vitest';
import { cleanLine, cleanMultiline, countLinks, normalizeForComparison } from './text.js';

describe('cleanLine', () => {
  it('recorta y colapsa espacios', () => {
    expect(cleanLine('  Juan   Pérez  ')).toBe('Juan Pérez');
  });

  it('quita caracteres de control y saltos de línea', () => {
    expect(cleanLine('Juan\u0000\u0007 Pérez\r\nInjected: header')).toBe('Juan Pérez Injected: header');
  });

  it('quita caracteres invisibles que cambian cómo se ve el texto', () => {
    expect(cleanLine('a\u200Bb\u202Ec\u2066d\uFEFFe')).toBe('abcde');
  });

  it('no convierte a HTML: el texto se guarda tal cual', () => {
    expect(cleanLine('<b>hola</b> & "adiós"')).toBe('<b>hola</b> & "adiós"');
  });

  it('normaliza las tildes a NFC', () => {
    expect(cleanLine('Pérez')).toBe('Pérez');
  });
});

describe('cleanMultiline', () => {
  it('conserva los saltos de línea pero no los excesos', () => {
    expect(cleanMultiline('Hola\r\n\r\n\r\n\r\nQuiero   un bumper\n  gracias  ')).toBe('Hola\n\nQuiero un bumper\ngracias');
  });

  it('quita los controles', () => {
    expect(cleanMultiline('a\u0000b\u0008c')).toBe('abc');
  });
});

describe('countLinks', () => {
  it('cuenta direcciones con http, https o www', () => {
    expect(countLinks('sin enlaces')).toBe(0);
    expect(countLinks('mira https://a.example y http://b.example')).toBe(2);
    expect(countLinks('www.a.example, www.b.example y https://c.example')).toBe(3);
    expect(countLinks('HTTPS://A.EXAMPLE')).toBe(1);
  });
});

describe('normalizeForComparison', () => {
  it('ignora mayúsculas y espacios de más', () => {
    expect(normalizeForComparison('  Quiero   UN Bumper ')).toBe('quiero un bumper');
  });
});
