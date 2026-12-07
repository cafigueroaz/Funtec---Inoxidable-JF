import { describe, expect, it } from 'vitest';
import { GENERAL_RATE_LIMIT } from './rate-limit.js';

describe('GENERAL_RATE_LIMIT', () => {
  it('es 300 peticiones cada 15 minutos (decidido)', () => {
    expect(GENERAL_RATE_LIMIT).toEqual({ windowMs: 15 * 60 * 1000, limit: 300 });
  });
});
