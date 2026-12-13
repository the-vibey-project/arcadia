import type { Instant } from '@arcadia/domain';

/**
 * What a lesson's practice keeps private: the answers and explanations to its checks, its
 * review cards and its held-out exam items. It lives only in the private bucket, at
 * `practiceKeyPath(lessonId)`, and is read on the server to grade an answer. Quotes stay in
 * practice.yaml: they are for review, not for learners.
 */
export interface PracticeKey {
  readonly lessonId: string;
  /** In the order of the lesson's checks. */
  readonly checks: readonly { readonly answer: number; readonly explain: string }[];
  readonly cards: readonly { readonly front: string; readonly back: string }[];
  readonly exam: readonly {
    readonly prompt: string;
    readonly choices: readonly string[];
    readonly answer: number;
    readonly explain: string;
  }[];
}

/** Reads a lesson's practice key from the private bucket. */
export interface PracticeKeysInterface {
  open(lessonId: string): Promise<PracticeKey | null>;
}

/** A signed-in learner's first answer to each check: the one that counts toward a grade. */
export interface CheckAttemptsInterface {
  /** Stores the attempt unless one exists for (userId, checkId); true when this one was stored. */
  recordFirst(userId: string, checkId: string, correct: boolean, at: Instant): Promise<boolean>;
}

export interface GradeCheckInput {
  readonly lessonId: string;
  /** 0-based, in the order of the lesson's checks. */
  readonly index: number;
  readonly choice: number;
  /** Whether the lesson is free, as the site's catalog says. */
  readonly free: boolean;
  /** null for a guest. */
  readonly userId: string | null;
}

export type GradeCheckResult =
  | { readonly status: 'not_found' }
  /** A premium lesson, for a guest or a learner without Pro. Nothing was read or written. */
  | { readonly status: 'locked' }
  /** The key or the learner's plan could not be read just now. */
  | { readonly status: 'unavailable' }
  | {
      readonly status: 'graded';
      readonly correct: boolean;
      readonly answer: number;
      readonly explain: string;
      /** True only when this answer was stored as the signed-in learner's first attempt. */
      readonly firstAttempt: boolean;
    };
