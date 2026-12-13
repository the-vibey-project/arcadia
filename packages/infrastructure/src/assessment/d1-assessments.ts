// Weekly challenge and final assessment attempts in D1's `assessment_attempt` (migrations/0001_baseline.sql).
// A challenge is stored once a week (INSERT … DO NOTHING); a final or quiz attempt is recorded
// only when the last one is at least a day old, checked and written in the same statement, so two tabs
// submitting at once cannot both count.
import type { AssessmentStoreInterface } from '@arcadia/application';
import { instant, type Instant } from '@arcadia/domain';
import type { D1Like } from '../account/d1-progress-store';

const boss = (week: string) => `boss:${week}`;
const finalOf = (book: string) => `final:${book}`;
const quizOf = (assignmentId: string) => `quiz:${assignmentId}`;

export class D1Assessments implements AssessmentStoreInterface {
  constructor(private readonly db: D1Like) {}

  async recordChallenge(
    userId: string,
    week: string,
    score: number,
    books: readonly string[],
    at: Instant,
  ): Promise<boolean> {
    const { results } = await this.db
      .prepare(
        `INSERT INTO assessment_attempt (userId, assessmentId, best, attempts, lastAttemptAt, books)
         VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT (userId, assessmentId) DO NOTHING
         RETURNING assessmentId`,
      )
      .bind(userId, boss(week), score, at, `,${books.join(',')},`)
      .all();
    return results.length > 0;
  }

  async challenge(userId: string, week: string): Promise<{ score: number } | null> {
    const { results } = await this.db
      .prepare(`SELECT best FROM assessment_attempt WHERE userId = ? AND assessmentId = ?`)
      .bind(userId, boss(week))
      .all();
    const row = results[0] as { best: number } | undefined;
    return row ? { score: row.best } : null;
  }

  async challengeScores(userId: string, book: string): Promise<{ score: number; at: Instant }[]> {
    const { results } = await this.db
      .prepare(
        `SELECT best, lastAttemptAt FROM assessment_attempt
         WHERE userId = ? AND assessmentId >= 'boss:' AND assessmentId < 'boss;'
           AND instr(books, ?) > 0
         ORDER BY lastAttemptAt`,
      )
      .bind(userId, `,${book},`)
      .all();
    return (results as { best: number; lastAttemptAt: Instant }[]).map((r) => ({
      score: r.best,
      at: r.lastAttemptAt,
    }));
  }

  recordFinal(
    userId: string,
    book: string,
    score: number,
    at: Instant,
    notAfter: Instant,
  ): Promise<boolean> {
    return this.record(userId, finalOf(book), score, at, notAfter);
  }

  recordQuiz(
    userId: string,
    assignmentId: string,
    score: number,
    at: Instant,
    notAfter: Instant,
  ): Promise<boolean> {
    return this.record(userId, quizOf(assignmentId), score, at, notAfter);
  }

  final(userId: string, book: string) {
    return this.attempt(userId, finalOf(book));
  }

  quiz(userId: string, assignmentId: string) {
    return this.attempt(userId, quizOf(assignmentId));
  }

  /** One upsert: best kept, counted, and refused while the last attempt is after `notAfter`. */
  private async record(
    userId: string,
    assessmentId: string,
    score: number,
    at: Instant,
    notAfter: Instant,
  ): Promise<boolean> {
    const { results } = await this.db
      .prepare(
        `INSERT INTO assessment_attempt (userId, assessmentId, best, attempts, lastAttemptAt)
         VALUES (?, ?, ?, 1, ?)
         ON CONFLICT (userId, assessmentId) DO UPDATE SET
           best = max(assessment_attempt.best, excluded.best),
           attempts = assessment_attempt.attempts + 1,
           lastAttemptAt = excluded.lastAttemptAt
         WHERE assessment_attempt.lastAttemptAt <= ?
         RETURNING attempts`,
      )
      .bind(userId, assessmentId, score, at, notAfter)
      .all();
    return results.length > 0;
  }

  private async attempt(
    userId: string,
    assessmentId: string,
  ): Promise<{ best: number; attempts: number; lastAttemptAt: Instant } | null> {
    const { results } = await this.db
      .prepare(
        `SELECT best, attempts, lastAttemptAt FROM assessment_attempt
         WHERE userId = ? AND assessmentId = ?`,
      )
      .bind(userId, assessmentId)
      .all();
    const row = results[0] as { best: number; attempts: number; lastAttemptAt: string } | undefined;
    return row
      ? { best: row.best, attempts: row.attempts, lastAttemptAt: instant(row.lastAttemptAt) }
      : null;
  }
}
