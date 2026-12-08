import type { Config } from '../src/config/env.js';

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    nodeEnv: 'test',
    port: 0,
    corsOrigins: ['https://www.inoxidablejf.com'],
    trustProxy: 0,
    logLevel: 'silent',
    // Valor ficticio: las pruebas sin base (salud, superficie, logs) no llegan a consultarla.
    databaseUrl: 'postgresql://funtec_app:clave-ficticia@localhost:5432/funtec_test',
    privacyPolicyVersion: 'prueba-1',
    swaggerEnabled: false,
    ...overrides,
  };
}
