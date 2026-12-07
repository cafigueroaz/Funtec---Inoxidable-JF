import type { Config } from '../src/config/env.js';

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    nodeEnv: 'test',
    port: 0,
    corsOrigins: ['https://www.inoxidablejf.com'],
    trustProxy: 0,
    logLevel: 'silent',
    // Valor ficticio: ninguna ruta de la fase 3 consulta la base.
    databaseUrl: 'postgresql://funtec_app:clave-ficticia@localhost:5432/funtec_test',
    ...overrides,
  };
}
