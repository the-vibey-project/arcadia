// The daily email to learners, run by the hourly Cron Trigger. Learners whose morning it is
// (DailyEmailPolicy's window, in their own time zone) and who have something to say get one
// email: the streak, the cards due, a link to /review and a one-click unsubscribe (RFC 8058), in
// the email design system (email/email-kit.ts). The day's count is reserved in D1 before any
// send, so the cap holds even if a send fails; a learner is marked as sent only once their
// email went out.
// Each email is its own call: Brevo's batch versions cannot carry per-learner headers.
import {
  addDays,
  DailyEmailPolicy,
  instant,
  StreakCalculator,
  type DailyCandidate,
  type IsoDate,
  type StreakCalculatorInterface,
} from '@arcadia/domain';
import type { EmailMessage, EmailSenderInterface } from './interfaces/account-ports.interface';
import type {
  DailyEmailClockInterface,
  DailyEmailLinks,
  DailyEmailStoreInterface,
} from './interfaces/daily-email-ports.interface';
import { EmailKit, weekStrip } from './email/email-kit';
import type { EmailKitInterface } from './email/interfaces/email-kit.interface';

/** Streak days read per learner: a longer streak still shows, as at least this many. */
export const STREAK_WINDOW_DAYS = 60;
/** Cards due before the end of a learner's day, read from 08:00 local. */
const DUE_WITHIN_MS = 16 * 60 * 60 * 1000;

export interface DailyEmailResult {
  readonly considered: number;
  readonly sent: number;
  readonly failed: number;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Saturday · 12 Dec": the learner's own day, shown at the top of their email. */
export function dayLabel(day: IsoDate): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  return `${String(WEEKDAYS[d.getUTCDay()])} · ${String(d.getUTCDate())} ${String(MONTHS[d.getUTCMonth()])}`;
}

export class SendDailyEmails {
  constructor(
    private readonly store: DailyEmailStoreInterface,
    private readonly sender: EmailSenderInterface,
    private readonly clock: DailyEmailClockInterface,
    private readonly links: DailyEmailLinks,
    private readonly logError: (message: string, error: unknown) => void,
    private readonly policy = new DailyEmailPolicy(),
    private readonly streak: StreakCalculatorInterface = new StreakCalculator(),
    /** The email design system, in the site's brand. */
    private readonly kit: EmailKitInterface = new EmailKit(),
  ) {}

  async run(): Promise<DailyEmailResult> {
    const now = this.clock.now();
    const zones = (await this.store.zones()).filter((zone) =>
      this.policy.inWindow(this.clock.localHour(now, zone)),
    );
    if (zones.length === 0) return { considered: 0, sent: 0, failed: 0 };
    const utcDay = this.clock.localDay(now, 'UTC');
    // Nothing more is read once the day's cap is spent, and never more learners than this run
    // may email: the run stays inside a cron invocation's 10 ms of CPU.
    const sentToday = await this.store.sentOn(utcDay);
    const room = this.policy.room(sentToday);
    if (room === 0) return { considered: 0, sent: 0, failed: 0 };
    const rows = await this.store.candidates(
      zones.map((zone) => ({ zone, today: this.clock.localDay(now, zone) })),
      instant(new Date(Date.parse(now) + DUE_WITHIN_MS).toISOString()),
      addDays(utcDay, -STREAK_WINDOW_DAYS),
      room,
    );
    const candidates = rows.map((r): DailyCandidate & { today: IsoDate } => {
      const { streak, activeToday } = this.streak.compute(r.streakDays, r.today);
      return {
        today: r.today,
        userId: r.userId,
        email: r.email,
        lastActiveDay: r.lastActiveDay,
        streak,
        activeToday,
        cardsDue: r.cardsDue,
      };
    });
    const picked = this.policy.pick(candidates, sentToday);
    if (picked.length === 0) return { considered: rows.length, sent: 0, failed: 0 };

    await this.store.reserve(utcDay, picked.length);
    const outcomes = await Promise.all(
      picked.map(async (c) => {
        try {
          await this.sender.send(await this.message(c));
          return { c, error: null };
        } catch (error) {
          return { c, error };
        }
      }),
    );
    const reached = outcomes.filter((o) => o.error === null).map((o) => o.c);
    const errors = outcomes.filter((o) => o.error !== null).map((o) => o.error);
    if (errors.length > 0) {
      this.logError(
        `daily email: ${String(errors.length)} not sent; tried again next hour`,
        errors[0],
      );
    }
    if (reached.length > 0) {
      await this.store.markSent(reached.map((c) => ({ userId: c.userId, day: c.today })));
    }
    return { considered: rows.length, sent: reached.length, failed: errors.length };
  }

  private async message(c: DailyCandidate & { today: IsoDate }): Promise<EmailMessage> {
    const { subject, lines } = this.policy.content(c);
    const { origin } = this.links;
    const review = `${origin}/review`;
    const unsubscribe = await this.links.unsubscribe(c.userId);
    const html = this.kit.page({
      title: subject,
      preheader: lines.join(' '),
      kicker: dayLabel(c.today),
      body: [
        this.kit.eyebrow('Your morning'),
        this.kit.heading(c.cardsDue > 0 ? 'Your cards are ready.' : 'Keep the fire going.'),
        // One line under the heading: the tiles say the rest.
        ...lines.slice(0, 1).map((l) => this.kit.paragraph(l)),
        this.kit.tiles([
          ...(c.streak > 0
            ? [
                {
                  value: `🔥 ${String(c.streak)}`,
                  label: 'Day streak',
                  detail: c.activeToday ? 'Kept today' : 'Not yet today',
                  accent: true,
                },
              ]
            : []),
          ...(c.cardsDue > 0
            ? [
                {
                  value: String(c.cardsDue),
                  label: 'Cards due',
                  detail: `About ${String(Math.max(1, Math.ceil(c.cardsDue / 2)))} min`,
                },
              ]
            : []),
        ]),
        c.streak > 0 ? this.kit.week(weekStrip(c.streak, c.activeToday, c.today)) : '',
        this.kit.button("Start today's review", review),
      ].join('\n'),
      footer: this.kit.footer(
        ['One short email in your morning, only when there is something to do.'],
        [
          { text: 'Email settings', href: `${origin}/account` },
          { text: 'Stop these emails', href: unsubscribe },
        ],
      ),
    });
    return {
      to: c.email,
      subject,
      text: [...lines, `Your daily review: ${review}`, `Stop these emails: ${unsubscribe}`].join(
        '\n\n',
      ),
      html,
      headers: {
        'List-Unsubscribe': `<${unsubscribe}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    };
  }
}
