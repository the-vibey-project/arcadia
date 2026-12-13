import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

// Per-layer 100% floors (vibey gate 4, TypeScript edition). One run, one threshold per
// layer, so a fully covered layer can never hide a gap in another one. The keys are
// top-level `coverage.thresholds` globs; `test/coverage-floors.test.ts` fails if any
// floor is lowered or a layer is dropped.
const FULL = { statements: 100, branches: 100, functions: 100, lines: 100 } as const;

export const LAYER_FLOORS = {
  'packages/domain/src/**': FULL,
  'packages/application/src/**': FULL,
  'packages/platform/src/**': FULL,
  'packages/infrastructure/src/**': FULL,
} as const;

// The two apps are held to floors at their measured coverage, raised as tests are added and never
// lowered (test/coverage-floors.test.ts). apps/web/lib modules that read Cloudflare bindings
// (`import { env } from 'cloudflare:workers'`) cannot load under Node: they are the composition
// root's wiring, covered by the build and the smoke test, and found here by that import rather
// than listed by hand.
const LIB = 'apps/web/lib';
export const BINDING_WIRING = readdirSync(join(import.meta.dirname, LIB))
  .filter((name) => name.endsWith('.ts'))
  .filter((name) =>
    /^import \{ env \} from 'cloudflare:workers';$/m.test(
      // A file name readdirSync just listed in this repository's own folder, not outside input.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      readFileSync(join(import.meta.dirname, LIB, name), 'utf8'),
    ),
  )
  .map((name) => `${LIB}/${name}`);

export const APP_FLOORS = {
  // Measured 2026-12-13: 92.44 / 90.84 / 88.65 / 93.11 and 83.6 / 75 / 72.63 / 83.33.
  'apps/web/lib/**': { statements: 92, branches: 90, functions: 88, lines: 93 },
  'apps/importer/src/**': { statements: 83, branches: 75, functions: 72, lines: 83 },
} as const;

export default defineConfig({
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'apps/importer/test/**/*.test.ts',
      'apps/web/test/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'apps/web/lib/**/*.ts', 'apps/importer/src/**/*.ts'],
      // Interfaces declare types only and compile to nothing.
      exclude: ['**/interfaces/**', '**/index.ts', '**/edge.ts', ...BINDING_WIRING],
      reporter: ['text', 'json-summary'],
      thresholds: { ...LAYER_FLOORS, ...APP_FLOORS },
    },
  },
});
