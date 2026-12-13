import type { Instant, IsoDate } from '@arcadia/domain';

/** A time zone in its morning, and the date there. */
export interface ZoneDay {
  readonly zone: string;
  readonly today: IsoDate;
}

/** One learner who may get today's email: what D1 knows, before the policy decides. */
export interface DailyEmailRow {
  readonly userId: string;
  /** A verified address; unverified ones are never read. */
  readonly email: string;
  readonly timeZone: string;
  /** The date in that zone now (the ZoneDay it was read for). */
  readonly today: IsoDate;
  /** Days that counted for the streak, within the window read. */
  readonly streakDays: readonly IsoDate[];
  readonly lastActiveDay: IsoDate | null;
  readonly cardsDue: number;
}

export interface DailyEmailStoreInterface {
  /** Time zones of learners whose daily email is on. */
  zones(): Promise<string[]>;
  /**
   * Learners in these zones with the email on, no email yet on that zone's date and something
   * that may be news (cards due, a recent streak day), most recently active
   * first, at most `limit`.
   */
  candidates(
    zones: readonly ZoneDay[],
    dueBefore: Instant,
    since: IsoDate,
    limit: number,
  ): Promise<DailyEmailRow[]>;
  /** Emails reserved on a UTC day. */
  sentOn(day: IsoDate): Promise<number>;
  reserve(day: IsoDate, count: number): Promise<void>;
  /** Each learner's local date of the email they got. */
  markSent(sent: readonly { userId: string; day: IsoDate }[]): Promise<void>;
  setDailyEmail(userId: string, on: boolean): Promise<void>;
  dailyEmail(userId: string): Promise<boolean>;
}

export interface DailyEmailClockInterface {
  now(): Instant;
  localDay(at: Instant, timeZone: string): IsoDate;
  localHour(at: Instant, timeZone: string): number;
}

export interface DailyEmailLinks {
  /** The site's origin, for the /review link. */
  readonly origin: string;
  /** The learner's one-click unsubscribe URL (a signed token). */
  unsubscribe(userId: string): Promise<string>;
}
