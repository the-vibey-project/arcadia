// What the build tells search engines and AI answer engines (docs/superpowers/specs/
// 2026-12-12-seo-leo-design.md): the pages for sitemap.xml and the links for llms.txt, from the
// catalog alone. Both list only public pages this site owns: never a locked lesson or session, a
// lesson published elsewhere first (it carries `original`), or an unlisted course (the demo).
// Paths are built here rather than through lib/catalog, which loads the catalog this build writes.
import type { LlmsDoc, SitemapEntry } from '@arcadia/domain';
import type { SiteBook, SiteCatalog, SiteLesson } from '../lib/catalog-types';
import { SITE_NAME } from '../lib/site';
import { STATIC_PAGES } from '../lib/static-pages';

const coursePath = (book: SiteBook) => `/courses/${book.slug}`;

/** A free lesson this site is the original of: the only lessons search engines are told about. */
const ownFreeLessons = (book: SiteBook) =>
  book.chapters.flatMap((c) =>
    c.lessons
      .filter((l) => l.free && l.original === undefined)
      .map((l) => ({ lesson: l, path: `${coursePath(book)}/${c.slug}/${l.slug}` })),
  );

const listed = (catalog: SiteCatalog) => catalog.books.filter((b) => b.listed);

export function sitemapEntries(catalog: SiteCatalog): SitemapEntry[] {
  const entries: SitemapEntry[] = STATIC_PAGES.map((p) => ({ path: p.path }));
  for (const book of listed(catalog)) {
    const lastmod = book.generatedOn;
    entries.push({ path: coursePath(book), lastmod });
    if (book.syllabus) entries.push({ path: `${coursePath(book)}/syllabus`, lastmod });
    for (const { path } of ownFreeLessons(book)) entries.push({ path, lastmod });
    if (book.group) {
      entries.push({ path: `${coursePath(book)}/group`, lastmod });
      for (const s of book.group.sessions.filter((s) => s.free)) {
        entries.push({ path: `${coursePath(book)}/group/${s.slug}`, lastmod });
      }
    }
  }
  return entries;
}

const link = (title: string, path: string, note: string | undefined) =>
  note === undefined ? { title, path } : { title, path, note };

export function llmsDoc(catalog: SiteCatalog): LlmsDoc {
  const [home, ...rest] = STATIC_PAGES;
  const courses = listed(catalog).map((book) => ({
    title: book.title,
    links: [
      link(book.title, coursePath(book), book.details?.blurb),
      ...(book.syllabus
        ? [link(`${book.title}: syllabus`, `${coursePath(book)}/syllabus`, undefined)]
        : []),
      ...ownFreeLessons(book).map(({ lesson, path }: { lesson: SiteLesson; path: string }) =>
        link(lesson.title, path, lesson.summary),
      ),
    ],
  }));
  return {
    title: SITE_NAME,
    summary: home?.description ?? '',
    sections: [
      ...courses,
      { title: SITE_NAME, links: rest.map((p) => link(p.title, p.path, p.description)) },
    ],
  };
}
