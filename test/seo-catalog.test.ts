// After `npm run content`: the catalog's search fields (SEO spec). A course whose book.yaml
// names an `original` credits it (packages/domain original-urls); the sample courses are their
// own. Only free lessons carry a summary, so nothing premium can reach a description.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SiteCatalog } from '../apps/web/lib/catalog-types';

const catalog = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../apps/web/.content/catalog.json', import.meta.url)),
    'utf8',
  ),
) as SiteCatalog;
const book = (slug: string) => {
  const found = catalog.books.find((b) => b.slug === slug);
  if (!found) throw new Error(`no ${slug} in the catalog`);
  return found;
};
const lessons = (slug: string) => book(slug).chapters.flatMap((c) => c.lessons);
const all = catalog.books.flatMap((b) => b.chapters.flatMap((c) => c.lessons));

describe('the catalog’s search fields', () => {
  it('keeps the sample courses their own: no lesson claims an original elsewhere', () => {
    for (const slug of ['getting-started', 'demo']) {
      expect(lessons(slug).length).toBeGreaterThan(0);
      for (const l of lessons(slug)) expect(l.original).toBeUndefined();
    }
  });

  it('gives a summary to free lessons only, and never one too long for a description', () => {
    expect(all.filter((l) => !l.free && l.summary !== undefined).map((l) => l.id)).toEqual([]);
    expect(all.filter((l) => l.free && !l.summary).map((l) => l.id)).toEqual([]);
    expect(all.filter((l) => (l.summary ?? '').length > 155).map((l) => l.id)).toEqual([]);
  });

  it('dates every book by its manifest', () => {
    for (const b of catalog.books) expect(b.generatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
