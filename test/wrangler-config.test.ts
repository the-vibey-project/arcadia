// The Worker's per-environment settings that decide where it is served and who gets what for
// free. wrangler.jsonc is JSON with comments; TypeScript's own reader parses it. `npm run setup`
// fills in the real values; these checks hold for the template and for every fork.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { PaidAccessList } from '@arcadia/domain';

interface Env {
  readonly vars?: Record<string, string>;
  readonly routes?: readonly { readonly pattern: string; readonly custom_domain?: boolean }[];
  readonly workers_dev?: boolean;
  readonly preview_urls?: boolean;
}
const path = join(__dirname, '../apps/web/wrangler.jsonc');
const config = ts.parseConfigFileTextToJson(path, readFileSync(path, 'utf8')).config as Env & {
  env: { preview: Env };
};
const environments = { production: config, preview: config.env.preview };

describe('wrangler.jsonc', () => {
  it.each(Object.entries(environments))(
    '%s: complimentary and paid-access lists are well formed',
    (_name, env) => {
      expect(() => PaidAccessList.parse(env.vars?.COMP_PRO_ACCOUNTS ?? '')).not.toThrow();
      expect(() => PaidAccessList.parse(env.vars?.PAID_ACCESS_ALLOWLIST ?? '')).not.toThrow();
    },
  );

  it('gives no one complimentary Pro on preview', () => {
    expect(config.env.preview.vars?.COMP_PRO_ACCOUNTS ?? '').toBe('');
  });

  it.each(Object.entries(environments))(
    '%s: is served on its own domain or on workers.dev, never both',
    (_name, env) => {
      const domain = (env.routes ?? []).length > 0;
      expect(env.workers_dev).toBe(!domain);
      expect(env.preview_urls).toBe(false);
    },
  );
});
