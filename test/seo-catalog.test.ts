// After `npm run content`: the catalog's search fields (SEO spec). Essays credit the portfolio,
// the copied docs credit GitHub, every other lesson is its own; only free lessons carry a
// summary, so nothing premium can reach a description.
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
  it('points every essay to its portfolio original', () => {
    const essays = lessons('essay-collection');
    expect(essays).toHaveLength(100);
    for (const l of essays) {
      expect(l.original).toMatch(
        /^https:\/\/blog\.example\.com\/essays\/[a-z0-9-]+$/,
      );
    }
    expect(new Set(essays.map((l) => l.original)).size).toBe(100);
  });

  it('points the copied docs to GitHub', () => {
    for (const slug of ['docs-course-two', 'paper-course']) {
      for (const l of lessons(slug)) {
        expect(l.original).toMatch(/^https:\/\/github\.com\/.+\.md$/);
      }
    }
  });

  it('keeps every other book its own', () => {
    for (const slug of ['sample-book', 'docs-course', 'second-book']) {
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
