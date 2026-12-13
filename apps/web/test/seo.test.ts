// Each page's title, description, canonical, robots and social card, and the structured data the
// course, lesson and home pages carry (SEO spec). Canonicals always name production; nothing
// premium reaches a description.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SiteBook, SiteChapter, SiteLesson } from '../lib/catalog-types';
import { SITE } from '../lib/site';
import {
  NOINDEX,
  SITE_ORIGIN,
  courseJsonLd,
  courseMeta,
  groupMeta,
  lessonJsonLd,
  lessonMeta,
  siteJsonLd,
  staticMeta,
  syllabusMeta,
} from '../lib/seo';

const lesson = (slug: string, free: boolean, extra: Partial<SiteLesson> = {}): SiteLesson => ({
  id: `own/${slug}`,
  slug,
  index: 0,
  title: slug.toUpperCase(),
  minutes: 5,
  free,
  ...extra,
});
const freeLesson = lesson('l1', true, { summary: 'A summary.' });
const lockedLesson = lesson('l2', false);
const c1: SiteChapter = {
  slug: 'c1',
  index: 1,
  title: 'Chapter One',
  free: true,
  lessons: [freeLesson],
};
const c2: SiteChapter = {
  slug: 'c2',
  index: 2,
  title: 'Chapter Two',
  free: false,
  lessons: [lockedLesson],
};
const own: SiteBook = {
  slug: 'own',
  title: 'Own Book',
  generatedOn: '2026-12-10',
  category: 'general',
  listed: true,
  assignments: [],
  textRights: 'full',
  allFree: false,
  lessonCount: 3,
  minutes: 100,
  chapters: [c1, c2],
  group: {
    sessions: [
      {
        number: 1,
        slug: 's1',
        title: 'First',
        free: true,
        prepare: [],
        questionCount: 3,
        agenda: [],
      },
      {
        number: 2,
        slug: 's2',
        title: 'Second',
        free: false,
        prepare: [],
        questionCount: 3,
        agenda: [],
      },
    ],
  },
};
const essay = lesson('e1', true, {
  summary: 'An essay.',
  original: 'https://blog.example.com/essays/e1',
});
const ch: SiteChapter = { slug: 'theme', index: 1, title: 'Theme', free: true, lessons: [essay] };
const essays: SiteBook = {
  ...own,
  slug: 'essays',
  title: 'Essays',
  allFree: true,
  lessonCount: 2,
  chapters: [ch],
};
const demo: SiteBook = { ...own, slug: 'demo', title: 'Demo', listed: false };
const card = (url: string) => [{ url, width: 1200, height: 630 }];

describe('page metadata', () => {
  it('names production as canonical, even in a preview build', () => {
    expect(SITE_ORIGIN).toBe('https://arcadia.example.com');
    expect(courseMeta(own).alternates?.canonical).toBe(`${SITE_ORIGIN}/courses/own`);
    expect(lessonMeta(own, c1, freeLesson).alternates?.canonical).toBe(
      `${SITE_ORIGIN}/courses/own/c1/l1`,
    );
  });

  it('describes a free lesson by its summary and a locked one by its outline, noindex', () => {
    const free = lessonMeta(own, c1, freeLesson);
    expect(free.title).toBe('L1 · Own Book');
    expect(free.description).toBe('A summary.');
    expect(free.robots).toBeUndefined();
    const locked = lessonMeta(own, c2, lockedLesson);
    expect(locked.title).toBe('L2 · Own Book');
    expect(locked.description).toBe('Lesson 1 of Chapter Two, in Own Book. Part of Pro.');
    expect(locked.robots).toEqual({ index: false, follow: true });
  });

  it('points a copied lesson to its original', () => {
    expect(lessonMeta(essays, ch, essay).alternates?.canonical).toBe(essay.original);
    expect(lessonMeta(essays, ch, essay).openGraph?.url).toBe(essay.original);
  });

  it('keeps a locked copied lesson its own canonical, beside its noindex', () => {
    const locked = lesson('d2', false, { original: 'https://github.com/o/r/blob/main/docs/x.md' });
    const meta = lessonMeta(essays, c2, locked);
    expect(meta.alternates?.canonical).toBe(`${SITE_ORIGIN}/courses/essays/c2/d2`);
    expect(meta.robots).toEqual(NOINDEX.robots);
  });

  it('keeps every demo page out of search', () => {
    expect(courseMeta(demo).robots).toEqual(NOINDEX.robots);
    expect(lessonMeta(demo, c1, freeLesson).robots).toEqual(NOINDEX.robots);
    expect(groupMeta(demo).robots).toEqual(NOINDEX.robots);
  });

  it('describes a course by its blurb, or by its size and what is free', () => {
    expect(courseMeta(own).description).toBe(
      'A 3-lesson course from Own Book: the first chapter is free.',
    );
    expect(courseMeta(essays).description).toBe(
      'A 2-lesson course from Essays: every lesson is free.',
    );
    expect(courseMeta({ ...own, details: { blurb: 'Feelings and faith.' } }).description).toBe(
      'Feelings and faith.',
    );
  });

  it('indexes the group page and the free session, not a locked one', () => {
    expect(groupMeta(own).alternates?.canonical).toBe(`${SITE_ORIGIN}/courses/own/group`);
    expect(groupMeta(own).robots).toBeUndefined();
    const [s1, s2] = own.group?.sessions ?? [];
    expect(groupMeta(own, s1).alternates?.canonical).toBe(`${SITE_ORIGIN}/courses/own/group/s1`);
    expect(groupMeta(own, s1).robots).toBeUndefined();
    expect(groupMeta(own, s2).robots).toEqual(NOINDEX.robots);
    expect(groupMeta(own, s1).title).toBe('Session 1: First');
  });

  it('describes a syllabus by its weeks, quizzes and hours, hiding the demo’s', () => {
    const graded = {
      ...own,
      assignments: [{ id: 'own/q', slug: 'q', title: 'Q', hours: 1 }],
      course: { hours: 46.7, checks: 0, examItems: 0, lessonIds: [] },
      syllabus: { units: [{ week: 1, title: 'W', lessons: 3, minutes: 100, quizzes: ['own/q'] }] },
    };
    const meta = syllabusMeta(graded);
    expect(meta.title).toBe('Syllabus · Own Book');
    expect(meta.description).toBe(
      'Own Book, week by week: 1 week, 1 quiz, a final assessment and a certificate, about 47 hours in all.',
    );
    expect(meta.alternates?.canonical).toBe(`${SITE_ORIGIN}/courses/own/syllabus`);
    expect(meta.robots).toBeUndefined();
    expect(syllabusMeta({ ...graded, listed: false }).robots).toEqual(NOINDEX.robots);
  });

  it('gives every page a social card whose URL is its canonical', () => {
    expect(courseMeta(own).openGraph?.images).toEqual(card('/og/own.jpg'));
    expect(courseMeta(own).openGraph?.url).toBe(`${SITE_ORIGIN}/courses/own`);
    expect(lessonMeta(own, c1, freeLesson).openGraph?.images).toEqual(card('/og/own.jpg'));
    expect(staticMeta('/pricing').openGraph?.images).toEqual(card('/og/site.jpg'));
    expect(staticMeta('/pricing').twitter).toMatchObject({ card: 'summary_large_image' });
  });

  it('gives an unlisted course the site card, since the build draws cards for listed ones only', () => {
    expect(courseMeta(demo).openGraph?.images).toEqual(card('/og/site.jpg'));
    expect(lessonMeta(demo, c1, freeLesson).openGraph?.images).toEqual(card('/og/site.jpg'));
  });

  it('describes a locked lesson in plain text, even when its chapter title has Markdown', () => {
    const marked = { ...c1, title: 'Run the `*loop` tools, **not** your own' };
    const description = lessonMeta(own, marked, lockedLesson).description;
    expect(description).toContain('of Run the *loop tools, not your own, in Own Book.');
    expect(description).not.toMatch(/[`]|\*\*/);
  });

  it('says nothing in structured data about an unlisted course', () => {
    expect(courseJsonLd(demo)).toEqual([]);
  });

  it('describes the static pages, the home page keeping the site title', () => {
    expect(staticMeta('/pricing')).toMatchObject({
      title: 'Pricing',
      alternates: { canonical: `${SITE_ORIGIN}/pricing` },
    });
    expect(staticMeta('/').title).toEqual({ absolute: 'Arcadia' });
    expect(staticMeta('/').alternates?.canonical).toBe(`${SITE_ORIGIN}/`);
    expect(() => staticMeta('/nowhere')).toThrow('/nowhere');
  });
});

describe('structured data', () => {
  it('marks up a course with its offers and, when known, its book', () => {
    const [course, crumbs] = courseJsonLd({
      ...own,
      details: { isbn: '979-8274310628', amazonUrl: 'https://shop.example.com/book' },
    });
    expect(course).toMatchObject({
      '@type': 'Course',
      name: 'Own Book',
      isAccessibleForFree: false,
      provider: { '@type': 'Organization', name: 'Example Learning LLC' },
      author: { '@type': 'Person', name: SITE.owner.name },
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'online',
        courseWorkload: 'PT2H',
      },
      offers: [
        { '@type': 'Offer', price: 0, priceCurrency: 'USD', category: 'Free' },
        {
          '@type': 'Offer',
          price: 12,
          priceCurrency: 'USD',
          category: 'Subscription',
          description: 'Pro monthly, every lesson and course',
        },
      ],
      about: { '@type': 'Book', isbn: '979-8274310628', sameAs: 'https://shop.example.com/book' },
    });
    expect(crumbs).toMatchObject({ '@type': 'BreadcrumbList' });
    expect(courseJsonLd(own)[0]).not.toHaveProperty('about');
  });

  it('rounds the workload up from the course hours, and marks a free course free', () => {
    const [course] = courseJsonLd({
      ...essays,
      course: { hours: 46.7, checks: 0, examItems: 0, lessonIds: [] },
    });
    expect(course).toMatchObject({
      isAccessibleForFree: true,
      hasCourseInstance: { courseWorkload: 'PT47H' },
    });
  });

  it('gives free lessons breadcrumbs, the chapter at its first lesson, and locked lessons none', () => {
    expect(lessonJsonLd(own, c1, freeLesson)).toEqual([
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Arcadia', item: `${SITE_ORIGIN}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Own Book',
            item: `${SITE_ORIGIN}/courses/own`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: 'Chapter One',
            item: `${SITE_ORIGIN}/courses/own/c1/l1`,
          },
          { '@type': 'ListItem', position: 4, name: 'L1' },
        ],
      },
    ]);
    expect(lessonJsonLd(own, c2, lockedLesson)).toEqual([]);
    expect(lessonJsonLd(demo, c1, freeLesson)).toEqual([]);
  });

  it('names the seller and the author on the home page', () => {
    const graph = siteJsonLd();
    expect(graph.map((o) => (o as { '@type': string })['@type'])).toEqual([
      'Organization',
      'Person',
      'WebSite',
    ]);
    // The author is `owner` in arcadia.config.ts; its home page appears only when it names one.
    expect(graph[1]).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: SITE.owner.name,
      ...(SITE.owner.url ? { url: SITE.owner.url } : {}),
    });
  });

  it('marks every app page noindex', () => {
    for (const page of [
      'account',
      'review',
      'challenge',
      'playground',
      'verify/[id]',
      'courses/[book]/assessment',
      'courses/[book]/assignments/[id]',
    ]) {
      const file = fileURLToPath(new URL(`../app/${page}/page.tsx`, import.meta.url));
      expect(readFileSync(file, 'utf8'), page).toContain('NOINDEX');
    }
  });
});
