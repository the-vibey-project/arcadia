import { instant, isoDate, type Instant, type IsoDate } from '@arcadia/domain';
import type {
  ClockInterface,
  InstantClockInterface,
  LearnerClockInterface,
} from '@arcadia/application';

const UTC = 'UTC';

/** `YYYY-MM-DD` in `timeZone`; en-CA formats dates that way. */
const dateIn = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);

/**
 * The calendar day in UTC, so CI and a laptop agree on which rights dates have passed; and, for
 * the habit loop, the calendar day in a learner's own time zone.
 */
export class SystemClock implements ClockInterface, InstantClockInterface, LearnerClockInterface {
  constructor(private readonly read: () => Date = () => new Date()) {}

  today(): IsoDate {
    return isoDate(this.read().toISOString().slice(0, 10));
  }

  now(): Instant {
    return instant(this.read().toISOString());
  }

  /** A zone Intl does not know gives the UTC date (Plan 4 ruling 9). */
  localDay(at: Instant, timeZone: string): IsoDate {
    const when = new Date(at);
    return isoDate(dateIn(when, this.isTimeZone(timeZone) ? timeZone : UTC));
  }

  /** The hour (0-23) at `at` in `timeZone`; a zone Intl does not know gives the UTC hour. */
  localHour(at: Instant, timeZone: string): number {
    const hour = new Intl.DateTimeFormat('en-GB', {
      timeZone: this.isTimeZone(timeZone) ? timeZone : UTC,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(at));
    return Number(hour);
  }

  isTimeZone(zone: string): boolean {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }
}
