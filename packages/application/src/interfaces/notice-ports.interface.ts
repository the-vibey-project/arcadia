import type { Instant, IsoDate, Usage } from '@arcadia/domain';

/** When each kind of notice to the site owner last went out. */
export interface NoticeLogInterface {
  lastSent(kind: string): Promise<Instant | null>;
  recordSent(kind: string, at: Instant): Promise<void>;
}

/** The Cloudflare account's usage per UTC day, for the usage alarms (M6). */
export interface UsageMeterInterface {
  /** Every day from `from` to `to`, inclusive, that has any usage. */
  days(from: IsoDate, to: IsoDate): Promise<ReadonlyMap<IsoDate, Usage>>;
}
