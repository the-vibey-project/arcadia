// The file edits `npm run setup` makes (scripts/setup-steps.ts), run on the real template files
// so a change to arcadia.config.ts or wrangler.jsonc that setup can no longer follow fails here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  configValue,
  fillDevVars,
  hostOf,
  parseDatabaseId,
  patchConfig,
  patchWrangler,
  wordmarkOf,
} from '../scripts/setup-steps';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
const answers = {
  name: "Maple's Academy",
  origin: 'https://learn.example.org',
  ownerName: 'Sam Example',
  seller: 'Example Teaching Ltd',
  governingLaw: 'England and Wales',
};

describe('npm run setup', () => {
  it('splits a name into the two words of its wordmark', () => {
    expect(wordmarkOf('Arcadia')).toEqual(['arc', 'adia']);
    expect(wordmarkOf('Maple Academy')).toEqual(['maple', 'academy']);
    expect(wordmarkOf('Go')).toEqual(['g', 'o']);
  });

  it('writes the basics into the template config and nothing else', () => {
    const template = read('arcadia.config.ts');
    const { text, missed } = patchConfig(template, answers);
    expect(missed).toEqual([]);
    expect(configValue(text, 'name')).toBe("Maple's Academy");
    expect(configValue(text, 'origin')).toBe('https://learn.example.org');
    expect(configValue(text, 'seller')).toBe('Example Teaching Ltd');
    expect(configValue(text, 'governingLaw')).toBe('England and Wales');
    expect(text).toContain("  wordmark: ['maple\\'s', 'academy'],");
    expect(text).toContain("  owner: { name: 'Sam Example' },");
    // Every other line is the template's own.
    const changed = text.split('\n').filter((line, i) => line !== template.split('\n')[i]);
    expect(changed).toHaveLength(6);
    // Running it again changes nothing.
    expect(patchConfig(text, answers).text).toBe(text);
  });

  it('reports a field it cannot find instead of guessing', () => {
    expect(patchConfig('export default {};', answers).missed).toContain('origin');
  });

  it('accepts only a bare https address', () => {
    expect(hostOf('https://learn.example.org')).toBe('learn.example.org');
    expect(hostOf('https://learn.example.org/')).toBe('learn.example.org');
    for (const bad of ['http://learn.example.org', 'https://x.org/courses', 'learn.example.org']) {
      expect(hostOf(bad), bad).toBeUndefined();
    }
  });

  it('writes the custom domains and database ids into wrangler.jsonc', () => {
    const template = read('apps/web/wrangler.jsonc');
    const ids = {
      production: '11111111-2222-3333-4444-555555555555',
      preview: '66666666-7777-8888-9999-000000000000',
    };
    const { text, missed } = patchWrangler(
      template,
      { production: 'learn.example.org', preview: 'preview.learn.example.org' },
      ids,
    );
    expect(missed).toEqual([]);
    const config = ts.parseConfigFileTextToJson('wrangler.jsonc', text).config as {
      routes: { pattern: string }[];
      d1_databases: { database_id: string }[];
      env: { preview: { routes: { pattern: string }[]; d1_databases: { database_id: string }[] } };
    };
    expect(config.routes[0]?.pattern).toBe('learn.example.org');
    expect(config.env.preview.routes[0]?.pattern).toBe('preview.learn.example.org');
    expect(config.d1_databases[0]?.database_id).toBe(ids.production);
    expect(config.env.preview.d1_databases[0]?.database_id).toBe(ids.preview);
  });

  it("reads the id from wrangler's output", () => {
    const id = 'abcdef01-2345-6789-abcd-ef0123456789';
    expect(parseDatabaseId(`[[d1_databases]]\ndatabase_id = "${id}"`)).toBe(id);
    expect(parseDatabaseId(`{ "database_id": "${id}" }`)).toBe(id);
    expect(parseDatabaseId('error')).toBeUndefined();
  });

  it('fills .dev.vars with fresh secrets and keeps what is already set', () => {
    const example = read('apps/web/.dev.vars.example');
    let n = 0;
    const secret = () => `s${String((n += 1))}`;
    const first = fillDevVars(example, undefined, secret);
    expect(first).toContain('BETTER_AUTH_SECRET=s1');
    expect(first).toContain('ACTION_TOKEN_SECRET=s2');
    expect(first).not.toContain('generate-with');
    const again = fillDevVars(example, `${first}\nBREVO_API_KEY=mine`, secret);
    expect(again).toContain('BETTER_AUTH_SECRET=s1');
    expect(again).toContain('BREVO_API_KEY=mine');
  });
});
