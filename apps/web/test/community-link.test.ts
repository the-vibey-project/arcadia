// The community link,
// linked where a learner looks for a person: the contact page, the pricing page and the footer.
// The privacy page says it is a separate service.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMUNITY } from '../lib/community';

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('the community link', () => {
  it('is the configured community chat', () => {
    expect(COMMUNITY).toEqual({
      name: 'the community chat',
      href: 'https://chat.example.com/invite',
    });
  });

  it('appears on the contact page, the pricing page and in the footer', () => {
    for (const page of ['app/contact/page.tsx', 'app/pricing/page.tsx', 'app/layout.tsx']) {
      expect(source(page), page).toContain('href={COMMUNITY.href}');
    }
  });

  it('is described on the privacy page as its own service', () => {
    const page = source('app/privacy/page.tsx');
    expect(page).toContain('<h2>The Discord</h2>');
    expect(page).toContain(
      'Discord is run by Discord Inc., under its own terms and privacy policy. Joining is up to you; we never tell Discord who you are on this site, and nothing you write there reaches your account here.',
    );
  });
});
