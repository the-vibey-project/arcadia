// Guards gate 4: the per-layer floors are top-level thresholds and must stay at 100%.
// Lowering one, or dropping a layer, fails here instead of silently loosening CI.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { APP_FLOORS, BINDING_WIRING, LAYER_FLOORS } from '../vitest.config';

describe('coverage floors', () => {
  it('holds every package layer at 100% on every metric', () => {
    const packages = readdirSync(new URL('../packages', import.meta.url));
    for (const name of packages) {
      const floor = LAYER_FLOORS[`packages/${name}/src/**` as keyof typeof LAYER_FLOORS];
      expect(floor, `packages/${name} has no coverage floor`).toEqual({
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      });
    }
  });

  it('holds both apps at least at the floors they reached, raised but never lowered', () => {
    const reached = {
      'apps/web/lib/**': { statements: 92, branches: 90, functions: 88, lines: 93 },
      'apps/importer/src/**': { statements: 83, branches: 75, functions: 72, lines: 83 },
    };
    for (const [glob, minimum] of Object.entries(reached)) {
      const floor = APP_FLOORS[glob as keyof typeof APP_FLOORS];
      for (const [metric, value] of Object.entries(minimum)) {
        expect(floor[metric as keyof typeof floor], `${glob} ${metric}`).toBeGreaterThanOrEqual(
          value,
        );
      }
    }
  });

  it('leaves out only the modules that read Cloudflare bindings, which Node cannot load', () => {
    expect(BINDING_WIRING.length).toBeGreaterThan(5);
    for (const file of BINDING_WIRING) {
      expect(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).toContain(
        "import { env } from 'cloudflare:workers';",
      );
    }
    expect(BINDING_WIRING).not.toContain('apps/web/lib/auth-options.ts');
  });
});
