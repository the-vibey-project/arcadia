import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SITE_CONFIG } from '@arcadia/domain';
import { describe, expect, it } from 'vitest';
import {
  SiteConfigError,
  SiteConfigLoader,
  validateSiteConfig,
} from '../src/config/site-config-loader';

describe('validateSiteConfig', () => {
  it('resolves nothing, or undefined, to the defaults', () => {
    expect(validateSiteConfig({})).toEqual(DEFAULT_SITE_CONFIG);
    expect(validateSiteConfig(undefined)).toEqual(DEFAULT_SITE_CONFIG);
  });

  it('keeps valid settings over the defaults', () => {
    const site = validateSiteConfig({
      name: 'Olympus',
      origin: 'https://courses.olympus.example',
      community: { name: 'the forum', href: 'https://forum.example.com' },
      billing: { currency: 'eur', lifetime: { enabled: true, seats: null } },
    });
    expect(site.name).toBe('Olympus');
    expect(site.billing.currency).toBe('eur');
    expect(site.billing.lifetime.seats).toBeNull();
    expect(site.community?.href).toBe('https://forum.example.com');
  });

  it('names every problem, a misspelt key included', () => {
    const bad = () =>
      validateSiteConfig({ nmae: 'x', theme: { accents: ['red', '#fff', '#000'] } }, 'site.ts');
    expect(bad).toThrow(/^site\.ts is not valid:\n {2}/);
    expect(bad).toThrow(/Unrecognized key: "nmae"/);
    expect(bad).toThrow(/theme\.accents\.0: must be a #rgb or #rrggbb colour/);
    expect(() => validateSiteConfig({ billing: { currency: 'USD' } })).toThrow(SiteConfigError);
    expect(() => validateSiteConfig(42)).toThrow(/\(root\)/);
  });

  it('wants an https origin with no path', () => {
    expect(() => validateSiteConfig({ origin: 'http://example.com' })).toThrow(
      /origin: must start with https/,
    );
    expect(() => validateSiteConfig({ origin: 'https://example.com/learn' })).toThrow(
      /origin: must be just the scheme and host, like https:\/\/example\.com/,
    );
  });

  it('refuses a category id used twice', () => {
    const category = DEFAULT_SITE_CONFIG.categories[0];
    expect(() => validateSiteConfig({ categories: [category, category] })).toThrow(
      /categories: "general" used twice/,
    );
  });
});

describe('SiteConfigLoader', () => {
  it("loads a config file's default export", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arcadia-config-'));
    const file = join(dir, 'arcadia.config.mjs');
    await writeFile(file, "export default { name: 'From a file' };\n");
    expect((await new SiteConfigLoader().load(file)).name).toBe('From a file');
  });

  it('falls back to the defaults when there is no file', async () => {
    const file = join(tmpdir(), 'arcadia-no-such-dir', 'arcadia.config.ts');
    expect(await new SiteConfigLoader().load(file)).toEqual(DEFAULT_SITE_CONFIG);
  });
});
