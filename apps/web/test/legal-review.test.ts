// The legal pages are Arcadia's templates. Until the operator sets `legal.reviewed: true` in
// arcadia.config.ts, each says so at its top (components/legal-page.tsx), so no site presents
// unread boilerplate as its final terms.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SITE_CONFIG } from '@arcadia/domain';
import { LEGAL_REVIEWED } from '../lib/legal';
import { SITE } from '../lib/site';

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('the legal pages', () => {
  it('start unreviewed, and follow the setting', () => {
    expect(DEFAULT_SITE_CONFIG.legal.reviewed).toBe(false);
    expect(LEGAL_REVIEWED).toBe(SITE.legal.reviewed);
  });

  it('say they are a draft until reviewed', () => {
    const shell = source('components/legal-page.tsx');
    expect(shell).toContain('{!LEGAL_REVIEWED && (');
    expect(shell).toContain('has not yet been reviewed for this site');
    for (const page of ['app/terms/page.tsx', 'app/privacy/page.tsx', 'app/refunds/page.tsx']) {
      expect(source(page), page).toContain('<LegalPage');
    }
  });
});
