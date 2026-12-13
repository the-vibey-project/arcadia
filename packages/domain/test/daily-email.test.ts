import { describe, expect, it } from 'vitest';
import {
  DAILY_EMAIL_CAP,
  DAILY_EMAILS_PER_RUN,
  DailyEmailPolicy,
  isoDate,
  type DailyCandidate,
} from '../src';

const policy = new DailyEmailPolicy();
const learner = (userId: string, over: Partial<DailyCandidate> = {}): DailyCandidate => ({
  userId,
  email: `${userId}@example.com`,
  lastActiveDay: isoDate('2026-12-11'),
  streak: 0,
  activeToday: false,
  cardsDue: 3,
  ...over,
});

describe('DailyEmailPolicy', () => {
  it('fits Brevo’s 300 a day beside sign-in links and the contact form', () => {
    expect(150 + 40 + DAILY_EMAIL_CAP).toBeLessThanOrEqual(300);
  });

  it("keeps to the site's own daily cap", () => {
    const small = new DailyEmailPolicy(3);
    expect(small.pick([learner('a'), learner('b')], 2).map((c) => c.userId)).toHaveLength(1);
    expect(small.pick([learner('a')], 3)).toEqual([]);
  });

  it('sends from 08:00 to 10:59 local time', () => {
    expect([7, 8, 10, 11].map((h) => policy.inWindow(h))).toEqual([false, true, true, false]);
  });

  it('never emails a learner with nothing to say', () => {
    const quiet = learner('quiet', { cardsDue: 0 });
    const keeping = learner('keeping', { cardsDue: 0, streak: 4 });
    const doneToday = learner('done', { cardsDue: 0, streak: 4, activeToday: true });
    const due = learner('due', { cardsDue: 1, lastActiveDay: isoDate('2026-12-10') });
    expect(policy.pick([quiet, keeping, doneToday, due], 0).map((c) => c.userId)).toEqual([
      'keeping',
      'due',
    ]);
  });

  it('keeps the most recently active learners when the day’s cap is near', () => {
    const picked = policy.pick(
      [
        learner('old', { lastActiveDay: isoDate('2026-11-01') }),
        learner('never', { lastActiveDay: null }),
        learner('recent', { lastActiveDay: isoDate('2026-12-11') }),
        learner('middle', { lastActiveDay: isoDate('2026-12-01') }),
      ],
      DAILY_EMAIL_CAP - 2,
    );
    expect(picked.map((c) => c.userId)).toEqual(['recent', 'middle']);
    expect(policy.pick([learner('a')], DAILY_EMAIL_CAP)).toEqual([]);
    expect(policy.pick([learner('a')], DAILY_EMAIL_CAP + 5)).toEqual([]);
  });

  it(`sends at most ${String(DAILY_EMAILS_PER_RUN)} in one run`, () => {
    const many = Array.from({ length: 60 }, (_, i) => learner(`u${String(i).padStart(2, '0')}`));
    expect(policy.pick(many, 0)).toHaveLength(DAILY_EMAILS_PER_RUN);
  });

  it('says what is due and the streak to keep, and nothing else', () => {
    expect(policy.content(learner('a', { cardsDue: 1 }))).toEqual({
      subject: '1 card is due for review today',
      lines: ['1 card is due for review today.'],
    });
    expect(policy.content(learner('a', { cardsDue: 0, streak: 1 }))).toEqual({
      subject: 'Keep your 1-day streak',
      lines: ['Your streak is 1 day. A lesson or a review today keeps it going.'],
    });
    expect(policy.content(learner('a', { cardsDue: 0, streak: 6 })).subject).toBe(
      'Keep your 6-day streak',
    );
    expect(policy.content(learner('a', { cardsDue: 2, streak: 6, activeToday: true }))).toEqual({
      subject: '2 cards are due for review today',
      lines: ['Your streak is 6 days.', '2 cards are due for review today.'],
    });
  });
});
