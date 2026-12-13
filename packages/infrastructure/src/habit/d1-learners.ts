// A learner's time zone in D1's `learner` table (migrations/0001_baseline.sql). SetTimeZone writes only
// when it changed, so this is one row a learner and almost never a write.
import type { LearnerStoreInterface } from '@arcadia/application';
import type { D1Like } from '../account/d1-progress-store';

const READ = `SELECT timeZone FROM learner WHERE userId = ?`;
const WRITE = `INSERT INTO learner (userId, timeZone) VALUES (?, ?)
  ON CONFLICT (userId) DO UPDATE SET timeZone = excluded.timeZone`;

export class D1Learners implements LearnerStoreInterface {
  constructor(private readonly db: D1Like) {}

  async timeZone(userId: string): Promise<string | null> {
    const { results } = await this.db.prepare(READ).bind(userId).all();
    return (results[0] as { timeZone: string } | undefined)?.timeZone ?? null;
  }

  async setTimeZone(userId: string, zone: string): Promise<void> {
    await this.db.prepare(WRITE).bind(userId, zone).all();
  }
}
