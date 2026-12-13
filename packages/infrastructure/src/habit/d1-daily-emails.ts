// The daily email's D1 side (migrations/0001_baseline.sql): who may get one this hour, the day's
// count against the cap, who got one, and each learner's switch. One read finds the learners
// in the zones whose morning it is, with their cards due and recent streak days; only verified
// addresses with the email on and no email yet today are read.
import type { DailyEmailRow, DailyEmailStoreInterface, ZoneDay } from '@arcadia/application';
import { isoDate, type Instant, type IsoDate } from '@arcadia/domain';
import type { D1Like } from '../account/d1-progress-store';

/** Two bound values a zone, inside D1's 100 a statement. */
const ZONES_PER_STATEMENT = 40;

interface Row {
  userId: string;
  email: string;
  timeZone: string;
  lastActiveDay: string | null;
  cardsDue: number;
  streakDays: string | null;
}

const list = (text: string | null) => (text === null ? [] : text.split(',').sort());

export class D1DailyEmails implements DailyEmailStoreInterface {
  constructor(private readonly db: D1Like) {}

  async zones(): Promise<string[]> {
    const { results } = await this.db
      .prepare('SELECT DISTINCT timeZone FROM learner WHERE dailyEmail = 1')
      .all();
    return (results as { timeZone: string }[]).map((r) => r.timeZone);
  }

  async candidates(
    zones: readonly ZoneDay[],
    dueBefore: Instant,
    since: IsoDate,
    limit: number,
  ): Promise<DailyEmailRow[]> {
    const rows: DailyEmailRow[] = [];
    for (let i = 0; i < zones.length; i += ZONES_PER_STATEMENT) {
      const group = zones.slice(i, i + ZONES_PER_STATEMENT);
      const todayOf = new Map(group.map((z) => [z.zone, z.today]));
      const which = group
        .map(() => '(l.timeZone = ? AND (l.lastDailyEmailDay IS NULL OR l.lastDailyEmailDay < ?))')
        .join(' OR ');
      // Only learners who may have news, most recently active first, at most `limit`: the
      // hourly run never reads (or dates) more learners than it may email.
      const { results } = await this.db
        .prepare(
          `SELECT * FROM (
             SELECT l.userId, u.email, l.timeZone,
               (SELECT MAX(day) FROM activity_day a WHERE a.userId = l.userId) AS lastActiveDay,
               (SELECT COUNT(*) FROM card_state c WHERE c.userId = l.userId AND c.due <= ?) AS cardsDue,
               (SELECT group_concat(day) FROM activity_day a
                 WHERE a.userId = l.userId AND a.streak <> 0 AND a.day >= ?) AS streakDays
             FROM learner l JOIN "user" u ON u.id = l.userId
             WHERE l.dailyEmail = 1 AND u.emailVerified = 1 AND (${which})
           )
           WHERE cardsDue > 0 OR streakDays IS NOT NULL
           ORDER BY lastActiveDay IS NULL, lastActiveDay DESC, userId
           LIMIT ?`,
        )
        .bind(dueBefore, since, ...group.flatMap((z) => [z.zone, z.today]), limit)
        .all();
      for (const r of results as unknown as Row[]) {
        rows.push({
          userId: r.userId,
          email: r.email,
          timeZone: r.timeZone,
          today: todayOf.get(r.timeZone) as IsoDate,
          streakDays: list(r.streakDays).map((d) => isoDate(d)),
          lastActiveDay: r.lastActiveDay === null ? null : isoDate(r.lastActiveDay),
          cardsDue: r.cardsDue,
        });
      }
    }
    return rows;
  }

  async sentOn(day: IsoDate): Promise<number> {
    const { results } = await this.db
      .prepare('SELECT sent FROM daily_email_day WHERE day = ?')
      .bind(day)
      .all();
    return (results[0] as { sent: number } | undefined)?.sent ?? 0;
  }

  async reserve(day: IsoDate, count: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO daily_email_day (day, sent) VALUES (?, ?)
         ON CONFLICT (day) DO UPDATE SET sent = sent + excluded.sent`,
      )
      .bind(day, count)
      .all();
  }

  async markSent(sent: readonly { userId: string; day: IsoDate }[]): Promise<void> {
    if (sent.length === 0) return;
    await this.db.batch(
      sent.map((s) =>
        this.db
          .prepare('UPDATE learner SET lastDailyEmailDay = ? WHERE userId = ?')
          .bind(s.day, s.userId),
      ),
    );
  }

  async setDailyEmail(userId: string, on: boolean): Promise<void> {
    // A learner with no row yet gets one in UTC; their browser's zone replaces it later.
    await this.db
      .prepare(
        `INSERT INTO learner (userId, timeZone, dailyEmail) VALUES (?, 'UTC', ?)
         ON CONFLICT (userId) DO UPDATE SET dailyEmail = excluded.dailyEmail`,
      )
      .bind(userId, on ? 1 : 0)
      .all();
  }

  async dailyEmail(userId: string): Promise<boolean> {
    const { results } = await this.db
      .prepare('SELECT dailyEmail FROM learner WHERE userId = ?')
      .bind(userId)
      .all();
    return (results[0] as { dailyEmail: number } | undefined)?.dailyEmail !== 0;
  }
}
