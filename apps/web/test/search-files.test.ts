// What the build tells search engines and AI answer engines about the site (SEO spec): the
// sitemap and llms.txt list public pages the site owns, never a locked lesson, a lesson published
// elsewhere first, or the unlisted demo course.
import { describe, expect, it } from 'vitest';
import type { SiteBook, SiteCatalog, SiteLesson } from '../lib/catalog-types';
import { STATIC_PAGES } from '../lib/static-pages';
import { llmsDoc, sitemapEntries } from '../scripts/search-files';

const lesson = (slug: string, free: boolean, extra: Partial<SiteLesson> = {}): SiteLesson => ({
  id: `x/${slug}`,
  slug,
  index: 1,
  title: slug.toUpperCase(),
  minutes: 5,
  free,
  ...extra,
});

const book = (over: Partial<SiteBook>): SiteBook => ({
  slug: 'own',
  title: 'Own Book',
  generatedOn: '2026-12-10',
  wing: 'faith_culture',
  listed: true,
  assignments: [],
  textRights: 'full',
  allFree: false,
  lessonCount: 2,
  minutes: 10,
  chapters: [],
  ...over,
});

const session = (slug: string, free: boolean) => ({
  number: 1,
  slug,
  title: slug,
  free,
  prepare: [],
  questionCount: 3,
  agenda: [],
});

const fixture: SiteCatalog = {
  contract: 'arcadia.site-catalog/v1',
  books: [
    book({
      chapters: [
        {
          slug: 'c1',
          index: 1,
          title: 'One',
          free: true,
          lessons: [lesson('l1', true, { summary: 'A summary.' })],
        },
        { slug: 'c2', index: 2, title: 'Two', free: false, lessons: [lesson('l2', false)] },
      ],
      group: { sessions: [session('s1', true), session('s2', false)] },
      details: { blurb: 'Feelings and faith.' },
      syllabus: { units: [] },
    }),
    book({
      slug: 'essays',
      title: 'Essays',
      allFree: true,
      generatedOn: '2026-12-11',
      chapters: [
        {
          slug: 'theme',
          index: 1,
          title: 'Theme',
          free: true,
          lessons: [
            lesson('e1', true, {
              summary: 'An essay.',
              original: 'https://blog.example.com/essays/e1',
            }),
          ],
        },
      ],
    }),
    book({
      slug: 'learn-demo',
      title: 'Demo',
      listed: false,
      chapters: [{ slug: 'd', index: 1, title: 'D', free: true, lessons: [lesson('d1', true)] }],
    }),
  ],
};

describe('sitemapEntries', () => {
  it('lists the static pages, courses, own free lessons and free sessions, nothing else', () => {
    expect(
      sitemapEntries(fixture)
        .map((e) => e.path)
        .sort(),
    ).toEqual([
      '/',
      '/contact',
      '/courses/essays',
      '/courses/own',
      '/courses/own/c1/l1',
      '/courses/own/group',
      '/courses/own/group/s1',
      '/courses/own/syllabus',
      '/help',
      '/pricing',
      '/privacy',
      '/refunds',
      '/terms',
    ]);
  });

  it('dates course pages, lessons and sessions by their manifest, static pages not at all', () => {
    const at = (path: string) => sitemapEntries(fixture).find((e) => e.path === path)?.lastmod;
    expect(at('/courses/own')).toBe('2026-12-10');
    expect(at('/courses/own/c1/l1')).toBe('2026-12-10');
    expect(at('/courses/own/group/s1')).toBe('2026-12-10');
    expect(at('/courses/essays')).toBe('2026-12-11');
    expect(at('/pricing')).toBeUndefined();
  });

  it('describes every static page', () => {
    expect(STATIC_PAGES.map((p) => p.path)).toEqual([
      '/',
      '/pricing',
      '/terms',
      '/privacy',
      '/refunds',
      '/help',
      '/contact',
    ]);
    for (const p of STATIC_PAGES) expect(p.description.length).toBeLessThanOrEqual(155);
  });
});

describe('llmsDoc', () => {
  const doc = llmsDoc(fixture);

  it('gives each listed course a section, then one for the site', () => {
    expect(doc.title).toBe('Arcadia');
    expect(doc.sections.map((s) => s.title)).toEqual(['Own Book', 'Essays', 'Arcadia']);
  });

  it('links a course page with its blurb, and its own free lessons with their summary', () => {
    expect(doc.sections[0]?.links).toEqual([
      { title: 'Own Book', path: '/courses/own', note: 'Feelings and faith.' },
      { title: 'Own Book: syllabus', path: '/courses/own/syllabus' },
      { title: 'L1', path: '/courses/own/c1/l1', note: 'A summary.' },
    ]);
  });

  it('never lists an essay, a locked lesson or the demo', () => {
    expect(doc.sections[1]?.links).toEqual([{ title: 'Essays', path: '/courses/essays' }]);
    const text = JSON.stringify(doc);
    expect(text).not.toContain('/courses/essays/');
    expect(text).not.toContain('/c2/');
    expect(text).not.toContain('learn-demo');
  });

  it('closes with pricing, the legal pages and help', () => {
    expect(doc.sections[2]?.links.map((l) => l.path)).toEqual([
      '/pricing',
      '/terms',
      '/privacy',
      '/refunds',
      '/help',
      '/contact',
    ]);
  });
});

describe('ogCardSvg', () => {
  it('draws a 1200×630 card with the title escaped and wrapped', async () => {
    const { ogCardSvg } = await import('../scripts/og-card');
    const svg = ogCardSvg('Essay Collection: <Essays> on a Very Long Title Indeed', 'A course');
    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain('Essay Collection');
    expect(svg).toContain('&lt;Essays&gt;');
    expect(svg).not.toContain('<Essays>');
    expect(svg.match(/<tspan x=/g)?.length).toBeGreaterThan(1);
    expect(svg).toContain('A course');
  });
});
