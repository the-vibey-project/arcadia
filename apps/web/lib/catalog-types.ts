// The site's view of the content, compiled at build time by scripts/build-content.ts from
// content/generated. The catalog holds structure only and is bundled into the Worker; each
// free lesson's body is a static file of its own (LessonBody, public/_lessons/<id>.json),
// read when the page is prerendered. A locked lesson's body goes to the private R2 bucket
// instead (.content/premium, then scripts/publish-premium.ts), so no premium text is ever
// bundled into the Worker or the static assets.

export interface Slide {
  readonly title: string;
  readonly points: readonly string[];
}

/** A check as the page shows it. Its answer stays on the server: /api/practice/check grades it. */
export interface QuickCheckPrompt {
  readonly prompt: string;
  readonly choices: readonly string[];
}

export interface Practice {
  readonly summary: string;
  readonly checks: readonly QuickCheckPrompt[];
  /** Unreviewed practice, present only in local previews (ARCADIA_SHOW_DRAFTS=1). */
  readonly draft: boolean;
}

export interface Runner {
  readonly language: 'javascript' | 'python';
  readonly code: string;
}

/** Where a runnable block sits in a lesson's HTML: `<div data-runner="0"></div>`. */
export const RUNNER_MARK = /<div data-runner="(\d+)"><\/div>/g;

export interface SiteLesson {
  readonly id: string;
  readonly slug: string;
  readonly index: number;
  readonly title: string;
  readonly minutes: number;
  /** Free: its LessonBody is a static file. Locked: the body is in the private R2 bucket. */
  readonly free: boolean;
  /** This lesson's stretch of the audiobook, once `arcadia audio` has published it. */
  readonly audio?: { readonly src: string; readonly seconds: number };
  /** A free lesson's description: its reviewed summary, cut to 155 characters. Never on a locked one. */
  readonly summary?: string;
  /** Where the text was published first (a portfolio essay, a GitHub page): its canonical URL. */
  readonly original?: string;
}

/** A free lesson's body, compiled from reviewed, committed Markdown. */
export interface LessonBody {
  readonly html: string;
  readonly slides: readonly Slide[];
  readonly practice?: Practice;
  /** Runnable code blocks, in order; the HTML marks each one's place (RUNNER_MARK). */
  readonly runners?: readonly Runner[];
}

export interface SiteChapter {
  readonly slug: string;
  readonly index: number;
  readonly title: string;
  readonly free: boolean;
  readonly lessons: readonly SiteLesson[];
}

export interface SessionText {
  readonly overview: string;
  readonly questions: readonly string[];
  readonly thisWeek: string;
  readonly goDeeper: string;
}

export interface SiteSession {
  readonly number: number;
  readonly slug: string;
  readonly title: string;
  readonly free: boolean;
  /** Chapters to finish before the meeting, linked to their first lesson. */
  readonly prepare: readonly { readonly title: string; readonly href: string }[];
  readonly questionCount: number;
  readonly agenda: readonly { readonly label: string; readonly minutes: number }[];
  /** The guide's own words: only for free sessions, and only while the text rights allow. */
  readonly text?: SessionText;
}

/** A reviewed quiz assignment as the catalog lists it: its questions and answers stay private. */
export interface SiteAssignment {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly hours: number;
  /** The course.yaml unit (week) that sets it, when one does. */
  readonly week?: number;
}

export interface SiteBook {
  readonly slug: string;
  readonly title: string;
  /** The day the import last wrote the book (the sitemap's lastmod). */
  readonly generatedOn: string;
  /** The published book behind the course, only as book.yaml states it. */
  readonly details?: {
    readonly isbn?: string;
    readonly amazonUrl?: string;
    readonly published?: string;
    readonly blurb?: string;
  };
  /** Its shelf on the home page: a category id from arcadia.config.ts. */
  readonly category: string;
  /** false: off the home page and course lists (the demo course); its pages still build. */
  readonly listed: boolean;
  /** Reviewed assignments from course.yaml, in unit order; empty without one. */
  readonly assignments: readonly SiteAssignment[];
  readonly textRights: 'excerpt' | 'full';
  /** Every lesson free (the essay track), rather than the first chapter only. */
  readonly allFree: boolean;
  readonly lessonCount: number;
  readonly minutes: number;
  readonly chapters: readonly SiteChapter[];
  /** Small-group mode, when the book has a discussion guide. */
  readonly group?: { readonly sessions: readonly SiteSession[] };
  /** A book with a course.yaml: what its grade and certificate are computed from. */
  readonly course?: CourseFacts;
  /** A graded course's weeks, for its syllabus page: titles and counts only, nothing premium. */
  readonly syllabus?: { readonly units: readonly SyllabusUnit[] };
}

/** Built from reviewed practice and course.yaml; nothing in it is an answer or a prompt. */
export interface SyllabusUnit {
  readonly week: number;
  readonly title: string;
  /** How many lessons the week reads, and their reading minutes. */
  readonly lessons: number;
  readonly minutes: number;
  /** The ids of the week's published quizzes (SiteBook.assignments). */
  readonly quizzes: readonly string[];
}

export interface CourseFacts {
  /** The course's computed hours (domain CourseHours). */
  readonly hours: number;
  /** Only when course.yaml declares them. */
  readonly credits?: number;
  /** Reviewed checks across the book: the denominator of the checks part of the grade. */
  readonly checks: number;
  readonly examItems: number;
  readonly lessonIds: readonly string[];
}

export interface SiteCatalog {
  readonly contract: 'arcadia.site-catalog/v1';
  readonly books: readonly SiteBook[];
}
