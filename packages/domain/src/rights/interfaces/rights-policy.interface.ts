import type { IsoDate } from '../../shared/iso-date';

/**
 * Publication rights for one book, from its `book.yaml`. KDP Select (ebook text) and ACX
 * (audiobook) are separate contracts with separate end dates, so they are separate fields.
 */
export interface BookRights {
  readonly text: 'excerpt' | 'full';
  readonly audio: 'none' | 'excerpt' | 'full';
  /** First day full text may be published (the day after the KDP Select term ends). */
  readonly textFullFrom?: IsoDate;
  /** First day the full audiobook may be published. */
  readonly audioFullFrom?: IsoDate;
}

export interface LessonWords {
  readonly id: string;
  readonly words: number;
}

export interface LessonRights {
  readonly lessonId: string;
  /** Words publishable from the start of the lesson; equals the lesson's words when full. */
  readonly textWords: number;
  /** Seconds of audio publishable; `'full'` for the whole chapter track. */
  readonly audioSeconds: number | 'full';
}

export interface RightsDecision {
  readonly text: 'excerpt' | 'full';
  readonly audio: 'none' | 'excerpt' | 'full';
  readonly lessons: readonly LessonRights[];
}

/** How an excerpt budget is shared across a book's lessons. Must never exceed `budget`. */
export interface ExcerptStrategy {
  allocate(lessons: readonly LessonWords[], budget: number): number[];
}

export interface RightsPolicyInterface {
  decide(rights: BookRights, lessons: readonly LessonWords[], today: IsoDate): RightsDecision;
}
