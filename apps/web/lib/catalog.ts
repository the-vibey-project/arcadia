// Server-side lookups over the compiled catalog. Imported only by server components, so
// the JSON is read at build/prerender time and never shipped to the browser whole.
import compiled from '../.content/catalog.json';
import type { SiteBook, SiteCatalog, SiteChapter, SiteLesson } from './catalog-types';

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

export const WING_LABEL = {
  faith_culture: 'Faith & Culture',
  code_ai: 'Code & AI',
  bridge: 'Faith & Technology',
} as const;

/** What a course is called in each wing, and what its chapters and lessons are. */
export const COURSE_KIND = {
  faith_culture: {
    label: 'Book study',
    chapter: 'Chapter',
    chapters: 'chapters',
    lesson: 'lesson',
    lessons: 'short lessons',
  },
  code_ai: {
    label: 'Build-along',
    chapter: 'Chapter',
    chapters: 'chapters',
    lesson: 'lesson',
    lessons: 'short lessons',
  },
  bridge: {
    label: 'Essay track',
    chapter: 'Theme',
    chapters: 'themes',
    lesson: 'essay',
    lessons: 'essays',
  },
} as const;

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
