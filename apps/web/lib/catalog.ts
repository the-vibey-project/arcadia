// Server-side lookups over the compiled catalog. Imported only by server components, so
// the JSON is read at build/prerender time and never shipped to the browser whole.
import compiled from '../.content/catalog.json';
import type { SiteCategory } from '@arcadia/domain';
import type { SiteBook, SiteCatalog, SiteChapter, SiteLesson } from './catalog-types';
import { SITE } from './site';

export const catalog = compiled as SiteCatalog;

export function findBook(slug: string): SiteBook | undefined {
  return catalog.books.find((b) => b.slug === slug);
}

export interface LessonLocation {
  readonly book: SiteBook;
  readonly chapter: SiteChapter;
  readonly lesson: SiteLesson;
  readonly previous?: { chapter: SiteChapter; lesson: SiteLesson };
  readonly next?: { chapter: SiteChapter; lesson: SiteLesson };
}

export function findLesson(
  book: string,
  chapter: string,
  lesson: string,
): LessonLocation | undefined {
  const found = findBook(book);
  if (!found) return undefined;
  const flat = found.chapters.flatMap((c) => c.lessons.map((l) => ({ chapter: c, lesson: l })));
  const i = flat.findIndex((x) => x.chapter.slug === chapter && x.lesson.slug === lesson);
  const here = flat[i];
  if (!here) return undefined;
  const previous = flat[i - 1];
  const next = flat[i + 1];
  return {
    book: found,
    ...here,
    ...(previous ? { previous } : {}),
    ...(next ? { next } : {}),
  };
}

export function findSession(book: string, session: string) {
  const found = findBook(book);
  const here = found?.group?.sessions.find((s) => s.slug === session);
  return found && here ? { book: found, session: here } : undefined;
}

export const groupHref = (book: string) => `/courses/${book}/group`;

export const lessonHref = (book: string, chapter: string, lesson: string) =>
  `/courses/${book}/${chapter}/${lesson}`;

/** The text colour of each accent (theme.accents in arcadia.config.ts). */
export const ACCENT_TEXT = ['text-accent-1', 'text-accent-2', 'text-accent-3'] as const;

/** The site's categories, in the order the home page shows them. */
export const categories: readonly SiteCategory[] = SITE.categories;

/**
 * A course's category: its label, accent and what its chapters and lessons are called. The
 * content build has already refused an unknown id, so the fallback is never reached in a build.
 */
export function categoryOf(book: { readonly category: string }): SiteCategory {
  const found = categories.find((c) => c.id === book.category) ?? categories[0];
  if (found === undefined) throw new Error('arcadia.config.ts has no categories');
  return found;
}

/** The card and course-page wording for how much of a course is free. */
export const freeOffer = (book: { readonly allFree: boolean }) =>
  book.allFree
    ? { note: 'every one free', start: 'Start reading' }
    : { note: 'first chapter free', start: 'Start the free chapter' };

/** A reviewed assignment the catalog lists, by its book and slug. */
export const findAssignment = (bookSlug: string, slug: string) => {
  const book = findBook(bookSlug);
  const assignment = book?.assignments.find((a) => a.slug === slug);
  return book && assignment ? { book, assignment } : undefined;
};
