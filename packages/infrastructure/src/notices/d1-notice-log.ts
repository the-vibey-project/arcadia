// When each kind of notice to the site owner last went out (`notice_log`, migrations/0001_baseline.sql).
import type { NoticeLogInterface } from '@arcadia/application';
import { instant, type Instant } from '@arcadia/domain';
import type { D1Like } from '../account/d1-progress-store';

export class D1NoticeLog implements NoticeLogInterface {
  constructor(private readonly db: D1Like) {}

  async lastSent(kind: string): Promise<Instant | null> {
    const { results } = await this.db
      .prepare('SELECT sentAt FROM notice_log WHERE kind = ?')
      .bind(kind)
      .all();
    const row = results[0] as { sentAt: string } | undefined;
    return row ? instant(row.sentAt) : null;
  }

  async recordSent(kind: string, at: Instant): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO notice_log (kind, sentAt) VALUES (?, ?)
         ON CONFLICT (kind) DO UPDATE SET sentAt = excluded.sentAt`,
      )
      .bind(kind, at)
      .all();
  }
}
