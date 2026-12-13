// A learner's first answer to each check, in D1's `check_attempt` table (migrations/0001_baseline.sql).
// One statement per answer: the insert does nothing when an attempt is already stored, and
// RETURNING says which happened, so a retry writes no row against D1's daily allowance.
import type { CheckAttemptsInterface } from '@arcadia/application';
import type { Instant } from '@arcadia/domain';
import type { D1Like } from './d1-progress-store';

const RECORD = `INSERT INTO check_attempt (userId, checkId, correct, attemptedAt)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (userId, checkId) DO NOTHING
  RETURNING checkId`;

export class D1CheckAttempts implements CheckAttemptsInterface {
  constructor(private readonly db: D1Like) {}

  async recordFirst(
    userId: string,
    checkId: string,
    correct: boolean,
    at: Instant,
  ): Promise<boolean> {
    const { results } = await this.db
      .prepare(RECORD)
      .bind(userId, checkId, correct ? 1 : 0, at)
      .all();
    return results.length === 1;
  }
}
