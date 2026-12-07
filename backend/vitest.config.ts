import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Las pruebas de base de datos comparten funtec_test y vacían tablas: van una a la vez.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
