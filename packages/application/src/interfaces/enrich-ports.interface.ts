// Ports for drafting practice with a model (arcadia enrich) and approving it (arcadia review).
import type { LessonDeck, LessonPractice } from '@arcadia/domain';

/** One lesson as the build sees it: the body that quotes are checked against. */
export interface LessonText {
  lessonId: string;
  title: string;
  body: string;
  /** The chapter the lesson sits in, when the manifest names one. */
  chapter?: string;
  /** Background a model is shown but the cache key ignores (other units of a course). */
  context?: string;
}

/** What a model drafts for a lesson; review decides `reviewed`. */
export type PracticeDraft = Omit<LessonPractice, 'lessonId' | 'reviewed'>;

/** What a model drafts as a lesson's slide deck; review decides `reviewed`. */
export type DeckDraft = Omit<LessonDeck, 'lessonId' | 'reviewed'>;

export type DraftOutcome<D = PracticeDraft> =
  | { kind: 'draft'; draft: D; costMicros: number }
  | { kind: 'failed'; reason: string; costMicros: number };

export interface EnricherInterface<D = PracticeDraft> {
  readonly model: string;
  /** Rejects with a message saying how to sign in when this way of drafting cannot run. */
  ready(): Promise<void>;
  /** The most one call for this lesson can cost, in micro-dollars, computed locally. */
  worstCaseMicros(lesson: LessonText): number;
  /** A typical call's cost, for the estimate printed before any spending. */
  expectedMicros(lesson: LessonText): number;
  /** Changes whenever the lesson body, the model or the prompt changes. */
  cacheKey(lesson: LessonText): string;
  /** Drafts practice; `problems` asks for a repair of an earlier draft. */
  draft(lesson: LessonText, problems?: string[]): Promise<DraftOutcome<D>>;
}

export interface LessonSourceInterface {
  /** Every lesson of a book, in manifest order. */
  lessons(bookSlug: string): Promise<LessonText[]>;
}

export interface PracticeStoreInterface {
  load(bookSlug: string): Promise<LessonPractice[]>;
  addDrafts(bookSlug: string, drafts: LessonPractice[]): Promise<void>;
  replace(bookSlug: string, entry: LessonPractice): Promise<void>;
  drop(bookSlug: string, lessonId: string): Promise<void>;
  /** Changes only the `reviewed` flag, leaving the rest of the entry as written. */
  setReviewed(bookSlug: string, lessonId: string, reviewed: boolean): Promise<void>;
}

export interface EnrichCacheInterface<D = PracticeDraft> {
  get(bookSlug: string, lessonId: string, key: string): Promise<D | null>;
  put(bookSlug: string, lessonId: string, key: string, draft: D): Promise<void>;
  /** Forgets a lesson's draft, so the next run drafts it afresh. */
  forget(bookSlug: string, lessonId: string): Promise<void>;
}

export interface DeckStoreInterface {
  load(bookSlug: string): Promise<LessonDeck[]>;
  addDrafts(bookSlug: string, decks: LessonDeck[]): Promise<void>;
  /** Changes only the `reviewed` flag, leaving the rest of the entry as written. */
  setReviewed(bookSlug: string, lessonId: string, reviewed: boolean): Promise<void>;
}

/** What one kind of draft (practice, slides) asks of the drafting loop (DraftBook). */
export interface DraftKindInterface<D> {
  /** Lessons that already have one, reviewed or not: they are not drafted again. */
  done(bookSlug: string): Promise<ReadonlySet<string>>;
  /** What keeps a draft from being written; empty when it may be. */
  problems(lesson: LessonText, draft: D): string[] | Promise<string[]>;
  /** Writes a draft unreviewed, the moment it passes. */
  save(bookSlug: string, lessonId: string, draft: D): Promise<void>;
}

/** A hold on part of the spending cap (platform's BudgetGuard satisfies this). */
export interface SpendingHold {
  readonly id: number;
  readonly micros: number;
}

export interface SpendingCapInterface {
  reserve(micros: number): SpendingHold | null;
  settle(hold: SpendingHold, actualMicros: number): void;
  release(hold: SpendingHold): void;
  readonly spentMicros: number;
}
