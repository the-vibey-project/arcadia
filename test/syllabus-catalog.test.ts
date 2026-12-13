// After `npm run content`: each graded course's syllabus, its weeks in order, covering every
// lesson once and naming each week's published quiz. Titles and counts only: nothing premium.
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

describe('the syllabus in the catalog', () => {
  const graded = catalog.books.filter((b) => b.course);

  it('belongs to every graded course and to no other', () => {
    expect(graded.length).toBeGreaterThan(0);
    for (const b of catalog.books) expect(Boolean(b.syllabus), b.slug).toBe(Boolean(b.course));
  });

  it('lists the weeks in order, covering every lesson once', () => {
    for (const b of graded) {
      const units = b.syllabus?.units ?? [];
      expect(units.map((u) => u.week)).toEqual(units.map((_, i) => i + 1));
      expect(
        units.reduce((n, u) => n + u.lessons, 0),
        b.slug,
      ).toBe(b.lessonCount);
      expect(
        units.reduce((n, u) => n + u.minutes, 0),
        b.slug,
      ).toBe(b.minutes);
      for (const u of units)
        expect(u.title.length, `${b.slug} week ${String(u.week)}`).toBeGreaterThan(0);
    }
  });

  it('names each week’s published quizzes', () => {
    for (const b of graded) {
      const listed = b.syllabus?.units.flatMap((u) => u.quizzes) ?? [];
      expect([...listed].sort(), b.slug).toEqual(b.assignments.map((a) => a.id).sort());
    }
  });
});
