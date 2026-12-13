import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SITE_CONFIG,
  defineSite,
  emailBudget,
  lookupKey,
  resolveSiteConfig,
} from '../src/site/site-config';

describe('resolveSiteConfig', () => {
  it('is the defaults when the operator sets nothing', () => {
    expect(resolveSiteConfig()).toEqual(DEFAULT_SITE_CONFIG);
    expect(resolveSiteConfig({})).toEqual(DEFAULT_SITE_CONFIG);
  });

  it('merges objects and keeps every default the operator left out', () => {
    const site = resolveSiteConfig({
      name: 'Olympus',
      legal: { seller: 'Olympus Ltd' },
      billing: { lifetime: { enabled: true } },
    });
    expect(site.name).toBe('Olympus');
    expect(site.legal).toEqual({ ...DEFAULT_SITE_CONFIG.legal, seller: 'Olympus Ltd' });
    expect(site.billing.lifetime).toEqual({
      ...DEFAULT_SITE_CONFIG.billing.lifetime,
      enabled: true,
    });
    expect(site.billing.monthly).toEqual(DEFAULT_SITE_CONFIG.billing.monthly);
  });

  it('treats a setting given as undefined as left out', () => {
    expect(resolveSiteConfig({ name: undefined }).name).toBe(DEFAULT_SITE_CONFIG.name);
  });

  it('replaces lists whole instead of merging them', () => {
    const site = resolveSiteConfig({
      sources: { deniedFolders: ['Drafts'] },
      theme: { accents: ['#000', '#111', '#222'] },
    });
    expect(site.sources.deniedFolders).toEqual(['Drafts']);
    expect(site.theme.accents).toEqual(['#000', '#111', '#222']);
  });

  it('adds an optional section the defaults leave out', () => {
    const community = { name: 'the forum', href: 'https://forum.example.com' };
    expect(resolveSiteConfig({ community }).community).toEqual(community);
    expect(DEFAULT_SITE_CONFIG.community).toBeUndefined();
  });

  it('never changes the defaults it merged over', () => {
    resolveSiteConfig({ legal: { seller: 'Changed' } });
    expect(DEFAULT_SITE_CONFIG.legal.seller).toBe('Example Learning LLC');
  });
});

describe('defineSite', () => {
  it('returns the settings it was given', () => {
    const input = { name: 'X' };
    expect(defineSite(input)).toBe(input);
  });
});

describe('emailBudget', () => {
  it("splits Brevo's free 300 a day as sign-in 150, contact 40 and daily 108", () => {
    expect(emailBudget(300)).toEqual({
      signInLinksPerDay: 150,
      contactPerDay: 40,
      dailyEmailsPerDay: 108,
    });
  });

  it('never goes negative or fractional', () => {
    expect(emailBudget(-5)).toEqual({
      signInLinksPerDay: 0,
      contactPerDay: 0,
      dailyEmailsPerDay: 0,
    });
    expect(emailBudget(100.9)).toEqual({
      signInLinksPerDay: 50,
      contactPerDay: 13,
      dailyEmailsPerDay: 36,
    });
  });
});

describe('lookupKey', () => {
  it('names each plan under the prefix', () => {
    expect(lookupKey('arcadia_pro', 'monthly')).toBe('arcadia_pro_monthly');
    expect(lookupKey('x', 'lifetime')).toBe('x_lifetime');
  });
});
