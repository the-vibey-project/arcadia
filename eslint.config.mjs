import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import security from 'eslint-plugin-security';

export default tseslint.config(
  {
    ignores: [
      'tools/kokoro/.venv/**',
      'node_modules/**',
      'coverage/**',
      '.remember/**',
      '.claude/**',
      'content/**',
      '**/dist/**',
      '**/.next/**',
      'apps/web/worker-configuration.d.ts',
      'apps/web/next.config.ts',
      'apps/web/postcss.config.mjs',
      'apps/web/public/pyodide/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  security.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Flags every `a[i]`, including typed numeric indexes; TypeScript already constrains
      // keys here, so it is pure noise. The plugin's other rules stay on.
      'security/detect-object-injection': 'off',
    },
  },
  {
    // The domain layer must stay pure: no wall clock, no randomness, no I/O.
    files: ['packages/domain/src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'fetch', 'crypto', 'setTimeout', 'setInterval'],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Inject a Clock instead.' },
        { object: 'Math', property: 'random', message: 'Inject an RNG instead.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'Inject a Clock instead.',
        },
      ],
    },
  },
  {
    files: ['**/*.config.*', '.dependency-cruiser.cjs', '**/*.mjs', '**/*.cjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // Build tooling run by Node on paths it computes itself (never request input).
    files: ['scripts/**/*.mjs', 'apps/*/scripts/**/*.ts', 'apps/*/vite.config.ts'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly' },
    },
    rules: { 'security/detect-non-literal-fs-filename': 'off' },
  },
  {
    // Importer adapters: every path comes from the committed catalog or the repo layout and
    // goes through confineToRoot (@arcadia/platform) before it is read or written.
    files: ['packages/infrastructure/src/**/*.ts', 'apps/importer/src/**/*.ts'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
    rules: { 'security/detect-non-literal-fs-filename': 'off' },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { module: 'writable', require: 'readonly' },
    },
  },
  {
    files: ['packages/*/test/**/*.ts', 'apps/*/test/**/*.ts', 'test/**/*.ts'],
    rules: { 'security/detect-non-literal-fs-filename': 'off' },
  },
);
