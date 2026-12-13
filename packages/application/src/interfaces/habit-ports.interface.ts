import type { Instant, IsoDate, Level, ReviewRating, StreakState } from '@arcadia/domain';

/** A flashcard as the review serves it. `id` is `<lessonId>#<8 hex of SHA-256(front)>`. */
export interface Card {
  readonly id: string;
  readonly front: string;
  readonly back: string;
}

/** The private card bank: a book's reviewed cards, by lesson id. */
export interface CardBankInterface {
  book(bookSlug: string): Promise<Readonly<Record<string, readonly Card[]>>>;
}

/** A card's FSRS state. `fsrs` is the scheduler's own JSON, opaque to everything else. */
export interface StoredCard {
  readonly cardId: string;
  readonly due: Instant;
  readonly fsrs: string;
}

export interface ReviewSchedulerInterface {
  /** The card's next state after `rating`; `previous` is null for a card never rated. */
  next(
    previous: string | null,
    rating: ReviewRating,
    at: Instant,
  ): Promise<{ due: Instant; fsrs: string }>;
}

export interface CardStateStoreInterface {
  /** Cards due at `now`, oldest due first. */
  due(userId: string, now: Instant, limit: number): Promise<StoredCard[]>;
  get(userId: string, cardIds: readonly string[]): Promise<Map<string, StoredCard>>;
  /** One batch. */
  save(userId: string, cards: readonly StoredCard[]): Promise<void>;
  /** Every card of one book this learner has a state for: one query, however many lessons. */
  known(userId: string, bookSlug: string): Promise<ReadonlySet<string>>;
  /** Drops states of cards that left their book. */
  forget(userId: string, cardIds: readonly string[]): Promise<void>;
}

export interface ActivityStoreInterface {
  /**
   * Adds XP to the learner's local day; `countsForStreak` marks the day active, `reviews` counts
   * reviewed cards toward the daily limit.
   */
  add(
    userId: string,
    day: IsoDate,
    xp: number,
    countsForStreak: boolean,
    reviews?: number,
  ): Promise<void>;
  /** Cards reviewed on one local day. */
  reviewsOn(userId: string, day: IsoDate): Promise<number>;
  days(userId: string): Promise<{ day: IsoDate; xp: number; streak: boolean; reviews: number }[]>;
}

/** Counts of what a learner has handed in and earned, for the achievements. */
export interface AchievementCountsInterface {
  counts(
    userId: string,
  ): Promise<{ assignments: number; challenges: number; certificates: number }>;
}

/** Every chapter of every book, as its lessons' ids. */
export interface ChapterIndexInterface {
  chapters(): readonly { readonly book: string; readonly lessonIds: readonly string[] }[];
}

export interface LearnerStoreInterface {
  timeZone(userId: string): Promise<string | null>;
  setTimeZone(userId: string, zone: string): Promise<void>;
}

export interface LearnerClockInterface {
  now(): Instant;
  /** The calendar date at `at` in `timeZone`; an unusable zone gives the UTC date. */
  localDay(at: Instant, timeZone: string): IsoDate;
  isTimeZone(zone: string): boolean;
}

/** Which lessons' cards this learner may review: free lessons, or every lesson with Pro. */
export interface ReviewAccess {
  canReview(lessonId: string): boolean;
}

export interface ReviewCard extends Card {
  readonly lessonId: string;
  readonly isNew: boolean;
}

export type Habit = StreakState & Level & { readonly xp: number; readonly timeZone: string | null };
