// Daily sign-in-link counters in D1's `sign_in_link_day` (migrations/0001_baseline.sql). Each key is one
// atomic statement: the first link of a day inserts the row, later ones raise it only while
// it is under the limit, and RETURNING says which happened. Keys are taken in order and the
// first refusal stops, so a refused request counts only up to the key that refused it.
import type { QuotaKey, SignInLinkQuotaInterface } from '@arcadia/application';
import type { IsoDate } from '@arcadia/domain';
import type { D1Like } from './d1-progress-store';

const TAKE = `INSERT INTO sign_in_link_day (day, key, sent) VALUES (?, ?, 1)
  ON CONFLICT (day, key) DO UPDATE SET sent = sent + 1 WHERE sent < ?
  RETURNING sent`;
const FORGET = 'DELETE FROM sign_in_link_day WHERE day < ?';

export class D1SignInLinkQuota implements SignInLinkQuotaInterface {
  constructor(private readonly db: D1Like) {}

  async take(day: IsoDate, keys: readonly QuotaKey[]): Promise<boolean> {
    for (const { key, limit } of keys) {
      const { results } = await this.db.prepare(TAKE).bind(day, key, limit).all();
      const [row] = results;
      if (!row) return false;
      // The day's first link: earlier days' counters are no longer needed.
      if (key === 'all' && row.sent === 1) await this.db.prepare(FORGET).bind(day).all();
    }
    return true;
  }
}
