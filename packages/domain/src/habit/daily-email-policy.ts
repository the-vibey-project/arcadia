// The daily email to learners: who gets one this hour and what it says. Each learner's email
// goes out in the morning of their own time zone, only when there is something to say (cards
// due, a streak to keep), and the day's total stays inside the site's email budget: at Brevo's
// free 300 a day, what sign-in links (150) and the contact form (40) leave, with 2 to spare. Past the cap the most
// recently active learners come first. It never holds lesson text or answers.
import type { IsoDate } from '../shared/iso-date';

export const DAILY_EMAIL_CAP = 108;
/** Each email is its own Brevo call (its unsubscribe header is the learner's own). */
export const DAILY_EMAILS_PER_RUN = 40;
/** Local hours the email may go out: from 08:00, and the next two hours for any left over. */
export const DAILY_EMAIL_FROM_HOUR = 8;
export const DAILY_EMAIL_UNTIL_HOUR = 11;

export interface DailyCandidate {
  readonly userId: string;
  readonly email: string;
  readonly lastActiveDay: IsoDate | null;
  readonly streak: number;
  readonly activeToday: boolean;
  readonly cardsDue: number;
}

export interface DailyEmailContent {
  readonly subject: string;
  readonly lines: readonly string[];
}

const count = (n: number, unit: string) => `${String(n)} ${unit}${n === 1 ? '' : 's'}`;
const due = (n: number) => `${count(n, 'card')} ${n === 1 ? 'is' : 'are'} due for review today`;

export class DailyEmailPolicy {
  /** cap: daily emails a UTC day, at most (the site's email budget sets it). */
  constructor(private readonly cap: number = DAILY_EMAIL_CAP) {}

  inWindow(localHour: number): boolean {
    return localHour >= DAILY_EMAIL_FROM_HOUR && localHour < DAILY_EMAIL_UNTIL_HOUR;
  }

  /** Something worth an email: cards due, or a streak not yet kept today. */
  hasNews(c: DailyCandidate): boolean {
    return c.cardsDue > 0 || (c.streak > 0 && !c.activeToday);
  }

  /** How many this run may send: the run's limit, within what the day's cap has left. */
  room(sentToday: number): number {
    return Math.max(0, Math.min(DAILY_EMAILS_PER_RUN, this.cap - sentToday));
  }

  /** Who gets this run's emails, most recently active first, inside the day's cap. */
  pick<T extends DailyCandidate>(candidates: readonly T[], sentToday: number): T[] {
    const room = this.room(sentToday);
    return candidates
      .filter((c) => this.hasNews(c))
      .sort(
        (a, b) =>
          (b.lastActiveDay ?? '').localeCompare(a.lastActiveDay ?? '') ||
          a.userId.localeCompare(b.userId),
      )
      .slice(0, room);
  }

  content(c: DailyCandidate): DailyEmailContent {
    const lines: string[] = [];
    if (c.streak > 0) {
      lines.push(
        c.activeToday
          ? `Your streak is ${count(c.streak, 'day')}.`
          : `Your streak is ${count(c.streak, 'day')}. A lesson or a review today keeps it going.`,
      );
    }
    if (c.cardsDue > 0) lines.push(`${due(c.cardsDue)}.`);
    const subject = c.cardsDue > 0 ? due(c.cardsDue) : `Keep your ${String(c.streak)}-day streak`;
    return { subject, lines };
  }
}
