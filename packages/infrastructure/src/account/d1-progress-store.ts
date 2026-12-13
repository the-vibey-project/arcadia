// A learner's finished lessons in D1's `lesson_progress` table (migrations/0001_baseline.sql). One row per
// (user, lesson), and the first record of a lesson is kept: a later claim, earlier or not,
// writes nothing. So an account writes at most one row per lesson, ever, and no stream of
// requests can spend D1's free daily writes (SyncProgress also drops unknown lessons). A
// guest's whole record lands in one batch: one round trip, all or nothing.
import type { ProgressStoreInterface } from '@arcadia/application';
import type { Completion, Instant } from '@arcadia/domain';

/** The slice of Workers' D1 prepared statement this adapter needs, so tests can pass SQLite. */
export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  all(): Promise<{ results: Record<string, unknown>[] }>;
}

/** The slice of Workers' D1Database this adapter needs. */
export interface D1Like {
  prepare(sql: string): D1StatementLike;
  batch(statements: D1StatementLike[]): Promise<unknown[]>;
}

/** D1 allows 100 bound values a statement: 33 rows of three, kept to a round 30. */
export const ROWS_PER_STATEMENT = 30;

const LIST = `SELECT lessonId, completedAt FROM lesson_progress
  WHERE userId = ? ORDER BY completedAt, lessonId`;

const upsert = (rows: number) => `INSERT INTO lesson_progress (userId, lessonId, completedAt)
  VALUES ${Array.from({ length: rows }, () => '(?, ?, ?)').join(', ')}
  ON CONFLICT (userId, lessonId) DO NOTHING
  RETURNING lessonId`;

export class D1ProgressStore implements ProgressStoreInterface {
  constructor(private readonly db: D1Like) {}

  async list(userId: string): Promise<Completion[]> {
    const { results } = await this.db.prepare(LIST).bind(userId).all();
    const rows = results as { lessonId: string; completedAt: string }[];
    return rows.map((r) => ({ lessonId: r.lessonId, completedAt: r.completedAt as Instant }));
  }

  /** The ids of lessons this call stored for the first time (each earns XP once). */
  async add(userId: string, completions: readonly Completion[]): Promise<string[]> {
    const statements: D1StatementLike[] = [];
    for (let i = 0; i < completions.length; i += ROWS_PER_STATEMENT) {
      const chunk = completions.slice(i, i + ROWS_PER_STATEMENT);
      const values = chunk.flatMap((c) => [userId, c.lessonId, c.completedAt]);
      statements.push(this.db.prepare(upsert(chunk.length)).bind(...values));
    }
    if (statements.length === 0) return [];
    // D1 answers a batch with each statement's result, RETURNING rows included.
    const results = (await this.db.batch(statements)) as { results: { lessonId: string }[] }[];
    return results.flatMap((r) => r.results.map((row) => row.lessonId));
  }
}
