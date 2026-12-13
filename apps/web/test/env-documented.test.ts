// Every optional setting the Worker reads through a cast (`readonly NAME?: string`) is named in
// wrangler.jsonc, where production secrets are listed, and in .dev.vars.example. A missing one
// switches a feature off without a word, as the usage alarms do without their two keys.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const here = (path: string): URL => new URL(`../${path}`, import.meta.url);
const read = (path: string): string => readFileSync(here(path), 'utf8');

function sources(dir: string): string[] {
  return readdirSync(here(dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => read(`${dir}/${f}`));
}

const names = [
  ...new Set(
    [...sources('lib'), ...sources('worker')].flatMap((text) =>
      [...text.matchAll(/readonly ([A-Z][A-Z0-9_]+)\??: string/g)].map((m) => m[1] ?? ''),
    ),
  ),
].sort();

describe('the settings the Worker reads', () => {
  it('finds the optional settings', () => {
    expect(names).toEqual(expect.arrayContaining(['ANALYTICS_API_TOKEN', 'CF_ACCOUNT_ID']));
  });

  it.each(names)('names %s in wrangler.jsonc', (name) => {
    expect(read('wrangler.jsonc')).toContain(name);
  });

  it.each(names)('names %s in .dev.vars.example', (name) => {
    expect(read('.dev.vars.example')).toContain(name);
  });
});
