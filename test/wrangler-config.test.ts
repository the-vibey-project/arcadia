// The Worker's per-environment vars that decide who gets what for free. wrangler.jsonc is
// JSON with comments; TypeScript's own reader parses it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { PaidAccessList } from '@arcadia/domain';

interface Vars {
  readonly vars?: Record<string, string>;
  readonly workers_dev?: boolean;
  readonly preview_urls?: boolean;
}
const path = join(__dirname, '../apps/web/wrangler.jsonc');
const config = ts.parseConfigFileTextToJson(path, readFileSync(path, 'utf8')).config as Vars & {
  env: { preview: Vars };
};

describe('wrangler.jsonc', () => {
  it('gives complimentary Pro in production to exactly the owner’s three sign-ins', () => {
    const entries = (config.vars?.COMP_PRO_ACCOUNTS ?? '').split(',').map((e) => e.trim());
    expect(entries.sort()).toEqual(
      [
        'email:owner@example.com',
        'github:1234567',
        'google:owner@example.com',
      ].sort(),
    );
    expect(() => PaidAccessList.parse(config.vars?.COMP_PRO_ACCOUNTS ?? '')).not.toThrow();
  });

  it('gives no one complimentary Pro on preview', () => {
    expect(config.env.preview.vars?.COMP_PRO_ACCOUNTS ?? '').toBe('');
  });

  it('serves the site only on its own domains, never on workers.dev', () => {
    for (const env of [config, config.env.preview]) {
      expect(env.workers_dev).toBe(false);
      expect(env.preview_urls).toBe(false);
    }
  });
});
