// XP per learner per local day in D1's `activity_day` (migrations/0001_baseline.sql): one row a day, so a
// year of daily use is 365 rows. A day counts toward the streak once anything that counts
// lands on it; a check alone adds XP but leaves the flag as it was.
import type { ActivityStoreInterface } from '@arcadia/application';
import { isoDate, type IsoDate } from '@arcadia/domain';
import type { D1Like } from '../account/d1-progress-store';

const ADD = `INSERT INTO activity_day (userId, day, xp, streak, reviews) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT (userId, day) DO UPDATE
  SET xp = xp + excluded.xp, streak = max(streak, excluded.streak),
    reviews = reviews + excluded.reviews`;

const REVIEWS = `SELECT reviews FROM activity_day WHERE userId = ? AND day = ?`;

const DAYS = `SELECT day, xp, streak, reviews FROM activity_day WHERE userId = ? ORDER BY day`;

export class D1Activity implements ActivityStoreInterface {
  constructor(private readonly db: D1Like) {}

  async add(
    userId: string,
    day: IsoDate,
    xp: number,
    countsForStreak: boolean,
    reviews = 0,
  ): Promise<void> {
    await this.db
      .prepare(ADD)
      .bind(userId, day, xp, countsForStreak ? 1 : 0, reviews)
      .all();
  }

  async reviewsOn(userId: string, day: IsoDate): Promise<number> {
    const { results } = await this.db.prepare(REVIEWS).bind(userId, day).all();
    return (results[0] as { reviews: number } | undefined)?.reviews ?? 0;
  }

  async days(
    userId: string,
  ): Promise<{ day: IsoDate; xp: number; streak: boolean; reviews: number }[]> {
    const { results } = await this.db.prepare(DAYS).bind(userId).all();
    return (results as { day: string; xp: number; streak: number; reviews: number }[]).map((r) => ({
      day: isoDate(r.day),
      xp: r.xp,
      streak: r.streak === 1,
      reviews: r.reviews,
    }));
  }
}
