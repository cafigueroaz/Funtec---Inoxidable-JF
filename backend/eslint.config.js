import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'generated/', 'src/generated/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // Los scripts locales (catálogo, cotizaciones) nunca se importan desde src/.
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/scripts', '**/scripts/**'],
              message: 'src/ no puede importar scripts/: son herramientas locales y no se despliegan.',
            },
          ],
        },
      ],
    },
  },
);
