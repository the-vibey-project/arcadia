import type { CourseGrade, GradeParts, Instant, Letter } from '@arcadia/domain';

/**
 * A multiple-choice item the server asks and grades: a reviewed check (the weekly challenge) or a
 * held-out exam item (the final assessment). Banks of them live only in the private bucket.
 * A check's id is `checkIdOf(lessonId, index)`, the id `check_attempt` uses; an exam item's is
 * `<lessonId>#e<index>`.
 */
export interface QuizItem {
  readonly id: string;
  readonly lessonId: string;
  readonly prompt: string;
  readonly choices: readonly string[];
  readonly answer: number;
  readonly explain: string;
}

/** A book's reviewed checks, by lesson id: `challenge/<book>.json`. */
export interface ChallengeBankInterface {
  book(slug: string): Promise<Readonly<Record<string, readonly QuizItem[]>>>;
}

/** A book's reviewed exam items: `exam/<book>.json`. */
export interface ExamBankInterface {
  book(slug: string): Promise<readonly QuizItem[]>;
}

/** Weekly challenge and final assessment attempts: `assessment_attempt` (migrations/0001_baseline.sql). */
export interface AssessmentStoreInterface {
  /** Stores the week's challenge score unless one exists: true when this one was stored. */
  recordChallenge(
    userId: string,
    week: string,
    score: number,
    books: readonly string[],
    at: Instant,
  ): Promise<boolean>;
  challenge(userId: string, week: string): Promise<{ readonly score: number } | null>;
  /** Scores of the challenges that drew on one book, oldest week first. */
  /** The learner's scored weekly challenges that drew on the book, oldest first (server time). */
  challengeScores(
    userId: string,
    book: string,
  ): Promise<readonly { readonly score: number; readonly at: Instant }[]>;
  /**
   * Records a final assessment attempt, keeping the best score, only when the last one was at or
   * before `notAfter`: checked and written in one statement. True when it was recorded.
   */
  recordFinal(
    userId: string,
    book: string,
    score: number,
    at: Instant,
    notAfter: Instant,
  ): Promise<boolean>;
  final(
    userId: string,
    book: string,
  ): Promise<{
    readonly best: number;
    readonly attempts: number;
    readonly lastAttemptAt: Instant;
  } | null>;
  /** Records a quiz attempt exactly as `recordFinal` does, under `quiz:<assignmentId>`. */
  recordQuiz(
    userId: string,
    assignmentId: string,
    score: number,
    at: Instant,
    notAfter: Instant,
  ): Promise<boolean>;
  quiz(
    userId: string,
    assignmentId: string,
  ): Promise<{
    readonly best: number;
    readonly attempts: number;
    readonly lastAttemptAt: Instant;
  } | null>;
}

/** What a learner has done in a book, for the course grade. */
export interface CourseRecordInterface {
  /** First attempts at the book's checks. */
  checks(
    userId: string,
    book: string,
  ): Promise<{ readonly correct: number; readonly answered: number }>;
  /** Each of the book's assignment quizzes the learner took, with its best score (a percentage). */
  assignments(
    userId: string,
    book: string,
  ): Promise<{ readonly assignmentId: string; readonly best: number }[]>;
}

/** A certificate, frozen when it was issued. */
export interface Certificate {
  readonly id: string;
  readonly userId: string;
  readonly book: string;
  readonly title: string;
  readonly percent: number;
  readonly letter: Letter;
  readonly hours: number;
  readonly credits: number | null;
  readonly name: string;
  readonly issuedAt: Instant;
}

export interface CertificateStoreInterface {
  /** Stores it unless the learner already has one for the book; returns the one stored. */
  issue(c: Certificate): Promise<Certificate>;
  byId(id: string): Promise<Certificate | null>;
  mine(userId: string, book: string): Promise<Certificate | null>;
}

/**
 * Signs the set of items served to a learner, so the server grades exactly what it served
 * without storing it: `scope` is the ISO week (a challenge) or the book (a final).
 */
export interface SignedSetInterface {
  issue(
    kind: 'challenge' | 'final' | 'quiz',
    userId: string,
    scope: string,
    ids: readonly string[],
  ): Promise<string>;
  /** The set, when the token is genuine, unexpired, of this kind and this learner's; else null. */
  open(
    token: string,
    kind: 'challenge' | 'final' | 'quiz',
    userId: string,
  ): Promise<{ readonly scope: string; readonly ids: readonly string[] } | null>;
}

/** A question as a browser receives it: no answer, no explanation. */
export interface ServedItem {
  readonly id: string;
  readonly prompt: string;
  readonly choices: readonly string[];
}

/** Each answer, revealed once the set is scored. */
export interface ItemResult {
  readonly id: string;
  readonly correct: boolean;
  readonly answer: number;
  readonly explain: string;
}

export type ChallengeView =
  | { readonly status: 'taken'; readonly week: string; readonly score: number }
  | { readonly status: 'too_few'; readonly have: number; readonly need: number }
  | {
      readonly status: 'open';
      readonly week: string;
      readonly token: string;
      readonly questions: readonly ServedItem[];
    };

export type ChallengeResult =
  | { readonly status: 'invalid' }
  | { readonly status: 'taken'; readonly score: number }
  | {
      readonly status: 'scored';
      readonly week: string;
      readonly score: number;
      readonly books: readonly string[];
      readonly results: readonly ItemResult[];
    };

/** A course's facts, from the build (`SiteBook.course` and its reviewed assignments). */
export interface CourseFacts {
  readonly book: string;
  readonly title: string;
  readonly lessonIds: readonly string[];
  /** Reviewed checks across the book. */
  readonly checks: number;
  /** The quiz assignments, with their hours. */
  readonly assignments: readonly { readonly id: string; readonly hours: number }[];
  readonly hours: number;
  readonly credits?: number;
}

export interface CourseFactsInterface {
  /** null for a book without a course.yaml. */
  of(book: string): CourseFacts | null;
}

export type FinalView =
  | { readonly status: 'not_found' }
  | {
      readonly status: 'locked';
      readonly lessonsLeft: number;
      readonly challengesLeft: number;
      /** Set when only the 14 days since the first challenge are missing. */
      readonly opensAt?: Instant;
    }
  | { readonly status: 'wait'; readonly until: Instant; readonly best: number }
  | {
      readonly status: 'open';
      readonly token: string;
      readonly items: readonly ServedItem[];
      readonly best: number | null;
    };

export type FinalResult =
  | { readonly status: 'invalid' }
  | { readonly status: 'wait'; readonly until: Instant }
  /**
   * Counts only: retakes draw on the same bank, so which items were right, or their answers,
   * would hand over the key (M5 Plan 6 review, I3).
   */
  | {
      readonly status: 'scored';
      readonly score: number;
      readonly best: number;
      readonly correct: number;
      readonly asked: number;
    };

export type QuizView =
  | { readonly status: 'not_found' }
  | { readonly status: 'wait'; readonly until: Instant; readonly best: number }
  | {
      readonly status: 'open';
      readonly token: string;
      readonly title: string;
      readonly scenario?: string;
      /** Prompts and choices only: never an answer or the quote it rests on. */
      readonly questions: readonly ServedItem[];
      readonly best: number | null;
    };

/** Counts only, like a final: a retake draws on the same questions. */
export type QuizResult =
  | { readonly status: 'invalid' }
  | { readonly status: 'wait'; readonly until: Instant }
  | {
      readonly status: 'scored';
      readonly score: number;
      readonly best: number;
      readonly correct: number;
      readonly asked: number;
    };

/** What `/verify/<id>` shows: the certificate without the account it belongs to. */
export type PublicCertificate = Omit<Certificate, 'userId'>;

export interface CourseGradeView {
  readonly grade: CourseGrade;
  readonly parts: GradeParts;
  readonly certificate: Certificate | null;
}

export type IssueResult =
  | { readonly status: 'issued'; readonly certificate: Certificate }
  | { readonly status: 'not_passed'; readonly grade: CourseGrade }
  | { readonly status: 'bad_name' }
  | { readonly status: 'not_found' };
