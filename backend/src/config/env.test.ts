import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './env.js';

const DATABASE_URL = 'postgresql://funtec_app:clave-ficticia@localhost:5432/funtec_dev';
const valid = { CORS_ORIGINS: 'http://localhost:4200', DATABASE_URL };

describe('loadConfig', () => {
  it('aplica los valores por defecto', () => {
    expect(loadConfig(valid)).toEqual({
      nodeEnv: 'development',
      port: 3000,
      corsOrigins: ['http://localhost:4200'],
      trustProxy: 0,
      logLevel: 'info',
      databaseUrl: DATABASE_URL,
    });
  });

  it('lee varios orígenes separados por comas', () => {
    const config = loadConfig({ ...valid, CORS_ORIGINS: 'https://www.inoxidablejf.com, http://localhost:4200' });
    expect(config.corsOrigins).toEqual(['https://www.inoxidablejf.com', 'http://localhost:4200']);
  });

  it('no arranca si falta CORS_ORIGINS y nombra la variable', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow(/CORS_ORIGINS/);
  });

  it('rechaza TRUST_PROXY=true', () => {
    expect(() => loadConfig({ ...valid, TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
  });

  it('acepta TRUST_PROXY numérico', () => {
    expect(loadConfig({ ...valid, TRUST_PROXY: '1' }).trustProxy).toBe(1);
  });

  it('rechaza CORS_ORIGINS=*', () => {
    expect(() => loadConfig({ ...valid, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
  });

  it('rechaza orígenes con ruta o barra final', () => {
    expect(() => loadConfig({ ...valid, CORS_ORIGINS: 'https://www.inoxidablejf.com/' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...valid, CORS_ORIGINS: 'https://www.inoxidablejf.com/app' })).toThrow(/CORS_ORIGINS/);
  });

  it('en producción exige https', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', CORS_ORIGINS: 'http://localhost:4200' })).toThrow(/https/);
    expect(loadConfig({ ...valid, NODE_ENV: 'production', CORS_ORIGINS: 'https://www.inoxidablejf.com' }).nodeEnv).toBe(
      'production',
    );
  });

  it('no arranca si falta DATABASE_URL y nombra la variable', () => {
    expect(() => loadConfig({ CORS_ORIGINS: 'http://localhost:4200' })).toThrow(/DATABASE_URL/);
  });

  it('DATABASE_URL debe ser una URL de PostgreSQL', () => {
    expect(() => loadConfig({ ...valid, DATABASE_URL: 'mysql://u:p@localhost/db' })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ ...valid, DATABASE_URL: 'no es una url' })).toThrow(/DATABASE_URL/);
  });

  it('rechaza un PUERTO inválido', () => {
    expect(() => loadConfig({ ...valid, PORT: '0' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...valid, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('el mensaje de error nombra la variable pero nunca muestra su valor', () => {
    const secret = 'valor-secreto-123';
    try {
      loadConfig({ CORS_ORIGINS: secret, TRUST_PROXY: secret, LOG_LEVEL: secret, DATABASE_URL: secret });
      expect.unreachable('debía lanzar');
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/CORS_ORIGINS/);
      expect(message).toMatch(/TRUST_PROXY/);
      expect(message).toMatch(/LOG_LEVEL/);
      expect(message).toMatch(/DATABASE_URL/);
      expect(message).not.toContain(secret);
    }
  });
});
