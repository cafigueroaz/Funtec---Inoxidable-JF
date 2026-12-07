import type { Config } from '../src/config/env.js';

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    nodeEnv: 'test',
    port: 0,
    corsOrigins: ['https://www.inoxidablejf.com'],
    trustProxy: 0,
    logLevel: 'silent',
    ...overrides,
  };
}
