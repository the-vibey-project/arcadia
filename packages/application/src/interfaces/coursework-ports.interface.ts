// Ports for drafting a book's coursework (arcadia coursework): the outline, then one assignment
// per outlined unit, each written into course.yaml unreviewed.
import type { CourseworkOutline, QuizDraft } from '@arcadia/domain';
import type { Course } from './assignment-ports.interface';

/** Each lesson's practice summary by lesson id, for the outline's prompt. */
export interface LessonSummariesInterface {
  summaries(bookSlug: string): Promise<ReadonlyMap<string, string>>;
}

/** A lesson's practice checks as practice.yaml holds them, reviewed or not. */
export interface LessonPracticeChecks {
  readonly lessonId: string;
  readonly checks: readonly { readonly prompt: string }[];
}

/** `content/sources/<book>/practice.yaml`: a quiz may not copy its lessons' check prompts. */
export interface LessonPracticeSourceInterface {
  load(bookSlug: string): Promise<readonly LessonPracticeChecks[]>;
}

/** `content/sources/<book>/coursework-outline.yaml`. */
export interface OutlineStoreInterface {
  load(bookSlug: string): Promise<CourseworkOutline | null>;
  save(bookSlug: string, outline: CourseworkOutline): Promise<void>;
}

/** `content/sources/<book>/course.yaml`, as drafting and review change it. */
export interface CourseStoreInterface {
  load(bookSlug: string): Promise<Course | null>;
  /** Writes a draft unreviewed, creating course.yaml from the outline when there is none. */
  add(bookSlug: string, outline: CourseworkOutline, id: string, draft: QuizDraft): Promise<void>;
  replace(bookSlug: string, id: string, draft: QuizDraft): Promise<void>;
  drop(bookSlug: string, id: string): Promise<void>;
  /** Changes only the `reviewed` flag, leaving the rest of the entry as written. */
  setReviewed(bookSlug: string, id: string, reviewed: boolean): Promise<void>;
}
