import type { IsoDate } from '../../shared/iso-date';
import type { Instant } from '../../progress/interfaces/progress-policy.interface';

export interface IsoWeekInterface {
  /** The ISO 8601 week of a calendar day, as `YYYY-Www`. */
  of(day: IsoDate): string;
}

export interface SeededOrderInterface {
  /** The items in an order fixed by `seed`: the same seed always gives the same order. */
  order<T>(items: readonly T[], seed: string): T[];
}

/** A reviewed check the weekly challenge may ask. */
export interface ChallengeCandidate {
  readonly id: string;
  readonly book: string;
}

export interface ChallengePolicyInterface {
  /** Up to CHALLENGE_SIZE ids, books interleaved; empty when the pool is under CHALLENGE_MIN. */
  pick(pool: readonly ChallengeCandidate[], seed: string): string[];
  /** The books a set of check ids came from, sorted. */
  books(ids: readonly string[]): string[];
  /** A whole percentage. */
  score(correct: number, asked: number): number;
}

export interface FinalGateInput {
  readonly lessonsTotal: number;
  readonly lessonsDone: number;
  /** Weekly challenges taken that drew on the book. */
  readonly challenges: number;
  /** When the oldest of those challenges was taken (server time); null before the first. */
  readonly firstChallengeAt: Instant | null;
  readonly lastAttemptAt: Instant | null;
  readonly now: Instant;
}

export type FinalGate =
  | { readonly status: 'open' }
  | {
      readonly status: 'locked';
      readonly lessonsLeft: number;
      readonly challengesLeft: number;
      /** Set when only the 14-day span is missing: when the final opens. */
      readonly opensAt?: Instant;
    }
  | { readonly status: 'wait'; readonly until: Instant };

export interface AssessmentPolicyInterface {
  gate(input: FinalGateInput): FinalGate;
}

export interface GradeInput {
  /** The book's quiz assignments. */
  readonly assignments: readonly {
    readonly id: string;
    readonly hours: number;
    /** The best quiz score as a percentage; null before the first attempt. */
    readonly best: number | null;
    readonly submitted: boolean;
  }[];
  /** The best final assessment score; null before the first attempt. */
  readonly final: number | null;
  /** Scores of the weekly challenges that drew on the book. */
  readonly challenges: readonly number[];
  /** First-attempt correct checks, out of the book's reviewed checks. */
  readonly checks: { readonly correct: number; readonly total: number };
  readonly lessonsDone: number;
  readonly lessonsTotal: number;
}

export type GradeGap = 'lessons' | 'assignments_unsubmitted' | 'final' | 'challenges';

export type Letter = 'A' | 'B' | 'C' | 'D' | 'F';

export interface CourseGrade {
  /** To one decimal. */
  readonly percent: number;
  readonly letter: Letter;
  readonly passed: boolean;
  readonly gaps: readonly GradeGap[];
}

/** Each part of the grade as a percentage; null where the part has nothing in it yet. */
export interface GradeParts {
  readonly assignments: number | null;
  readonly final: number | null;
  readonly challenges: number | null;
  readonly checks: number | null;
}

export interface GradePolicyInterface {
  of(input: GradeInput): CourseGrade;
  parts(input: GradeInput): GradeParts;
}

export interface CertificateNameInterface {
  /** The name to print, tidied; null when it cannot be printed. */
  clean(raw: unknown): string | null;
}
