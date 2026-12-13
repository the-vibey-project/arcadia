// The community link (`community` in arcadia.config.ts), linked where a learner looks for a
// person: the contact page, the pricing page and the footer. The privacy page says it is a
// separate service. A site without one mentions none.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMUNITY } from '../lib/community';
import { SITE } from '../lib/site';

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('the community link', () => {
  it('is the configured community, or none', () => {
    expect(COMMUNITY).toEqual(SITE.community);
  });

  it('appears on the contact page, the pricing page and in the footer, only when set', () => {
    for (const page of ['app/contact/page.tsx', 'app/pricing/page.tsx', 'app/layout.tsx']) {
      expect(source(page), page).toContain('{COMMUNITY && (');
      expect(source(page), page).toContain('href={COMMUNITY.href}');
    }
  });

  it('is described on the privacy page as its own service', () => {
    const page = source('app/privacy/page.tsx');
    expect(page).toContain('{COMMUNITY && (');
    expect(page).toContain('<h2>The community</h2>');
    expect(page).toContain('It is a separate service, under its own terms and privacy policy.');
  });
});
