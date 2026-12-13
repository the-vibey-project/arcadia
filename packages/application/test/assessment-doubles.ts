// In-memory doubles for the assessment ports, shared by the challenge, final and certificate tests.
import type { Instant } from '@arcadia/domain';
import type {
  AssessmentStoreInterface,
  CourseFacts,
  CourseFactsInterface,
  ChallengeBankInterface,
  ExamBankInterface,
  QuizItem,
  SignedSetInterface,
} from '../src';

export const quiz = (lessonId: string, n: number, prefix = '#'): QuizItem[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${lessonId}${prefix}${String(i)}`,
    lessonId,
    prompt: `Q ${lessonId} ${String(i)}`,
    choices: ['a', 'b', 'c'],
    answer: i % 3,
    explain: `because ${String(i)}`,
  }));

export class MemoryChallengeBank implements ChallengeBankInterface {
  reads: string[] = [];
  constructor(public books: Record<string, Record<string, QuizItem[]>>) {}
  book(slug: string) {
    this.reads.push(slug);
    return Promise.resolve(this.books[slug] ?? {});
  }
}

export class MemoryExamBank implements ExamBankInterface {
  constructor(public books: Record<string, QuizItem[]>) {}
  book(slug: string) {
    return Promise.resolve(this.books[slug] ?? []);
  }
}

export class MemorySignedSet implements SignedSetInterface {
  #sets = new Map<
    string,
    { kind: string; userId: string; scope: string; ids: readonly string[] }
  >();
  issue(
    kind: 'challenge' | 'final' | 'quiz',
    userId: string,
    scope: string,
    ids: readonly string[],
  ) {
    const token = `t${String(this.#sets.size + 1)}`;
    this.#sets.set(token, { kind, userId, scope, ids });
    return Promise.resolve(token);
  }
  open(token: string, kind: 'challenge' | 'final' | 'quiz', userId: string) {
    const set = this.#sets.get(token);
    return Promise.resolve(
      set && set.kind === kind && set.userId === userId ? { scope: set.scope, ids: set.ids } : null,
    );
  }
}

export class MemoryAttempts implements AssessmentStoreInterface {
  challenges = new Map<
    string,
    { score: number; books: readonly string[]; at: Instant | undefined }
  >();
  finals = new Map<string, { best: number; attempts: number; lastAttemptAt: Instant }>();
  recordChallenge(
    userId: string,
    week: string,
    score: number,
    books: readonly string[],
    at?: Instant,
  ) {
    const key = `${userId}|${week}`;
    if (this.challenges.has(key)) return Promise.resolve(false);
    this.challenges.set(key, { score, books, at });
    return Promise.resolve(true);
  }
  challenge(userId: string, week: string) {
    const row = this.challenges.get(`${userId}|${week}`);
    return Promise.resolve(row ? { score: row.score } : null);
  }
  challengeScores(userId: string, book: string) {
    return Promise.resolve(
      [...this.challenges.entries()]
        .filter(([key, row]) => key.startsWith(`${userId}|`) && row.books.includes(book))
        .map(([, row]) => ({ score: row.score, at: row.at as Instant }))
        .sort((x, y) => (x.at < y.at ? -1 : 1)),
    );
  }
  recordFinal(userId: string, book: string, score: number, at: Instant, notAfter: Instant) {
    const key = `${userId}|${book}`;
    const row = this.finals.get(key);
    if (row && row.lastAttemptAt > notAfter) return Promise.resolve(false);
    this.finals.set(key, {
      best: Math.max(row?.best ?? 0, score),
      attempts: (row?.attempts ?? 0) + 1,
      lastAttemptAt: at,
    });
    return Promise.resolve(true);
  }
  final(userId: string, book: string) {
    return Promise.resolve(this.finals.get(`${userId}|${book}`) ?? null);
  }
  quizzes = new Map<string, { best: number; attempts: number; lastAttemptAt: Instant }>();
  recordQuiz(userId: string, assignmentId: string, score: number, at: Instant, notAfter: Instant) {
    const key = `${userId}|${assignmentId}`;
    const row = this.quizzes.get(key);
    if (row && row.lastAttemptAt > notAfter) return Promise.resolve(false);
    this.quizzes.set(key, {
      best: Math.max(row?.best ?? 0, score),
      attempts: (row?.attempts ?? 0) + 1,
      lastAttemptAt: at,
    });
    return Promise.resolve(true);
  }
  quiz(userId: string, assignmentId: string) {
    return Promise.resolve(this.quizzes.get(`${userId}|${assignmentId}`) ?? null);
  }
}

export const facts = (over: Partial<CourseFacts> = {}): CourseFacts => ({
  book: 'b',
  title: 'The Book',
  lessonIds: ['b/c/l1', 'b/c/l2'],
  checks: 10,
  assignments: [
    { id: 'b/essay', hours: 3 },
    { id: 'b/code', hours: 1 },
  ],
  hours: 135.4,
  credits: 3,
  ...over,
});

export class MemoryFacts implements CourseFactsInterface {
  constructor(public books: Record<string, CourseFacts>) {}
  of(book: string) {
    return this.books[book] ?? null;
  }
}
