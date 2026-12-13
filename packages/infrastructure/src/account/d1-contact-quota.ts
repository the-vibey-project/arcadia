// The contact form's daily count, in D1's `contact_day` table (migrations/0001_baseline.sql). One statement
// per message, atomic under concurrent requests: the first message of a day inserts the row,
// later ones raise it only while it is under the limit, and RETURNING says which happened.
import type { ContactQuotaInterface } from '@arcadia/application';
import type { IsoDate } from '@arcadia/domain';
import type { D1Like } from './d1-progress-store';

const TAKE = `INSERT INTO contact_day (day, sent) VALUES (?, 1)
  ON CONFLICT (day) DO UPDATE SET sent = sent + 1 WHERE sent < ?
  RETURNING sent`;

export class D1ContactQuota implements ContactQuotaInterface {
  constructor(private readonly db: D1Like) {}

  async take(day: IsoDate, limit: number): Promise<boolean> {
    const { results } = await this.db.prepare(TAKE).bind(day, limit).all();
    return results.length === 1;
  }
}
