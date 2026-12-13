import { describe, expect, it } from 'vitest';
import { instant, isoDate, type Instant, type IsoDate } from '@arcadia/domain';
import {
  DescribeHabit,
  EarnXp,
  SetTimeZone,
  type ActivityStoreInterface,
  type LearnerClockInterface,
  type LearnerStoreInterface,
} from '../src';

export class MemoryActivity implements ActivityStoreInterface {
  rows = new Map<string, { day: IsoDate; xp: number; streak: boolean }>();
  reviews = new Map<string, number>();
  writes = 0;
  add(
    userId: string,
    day: IsoDate,
    xp: number,
    countsForStreak: boolean,
    reviews = 0,
  ): Promise<void> {
    this.writes += 1;
    const key = `${userId}|${day}`;
    const row = this.rows.get(key) ?? { day, xp: 0, streak: false };
    this.rows.set(key, { day, xp: row.xp + xp, streak: row.streak || countsForStreak });
    this.reviews.set(key, (this.reviews.get(key) ?? 0) + reviews);
    return Promise.resolve();
  }
  reviewsOn(userId: string, day: IsoDate): Promise<number> {
    return Promise.resolve(this.reviews.get(`${userId}|${day}`) ?? 0);
  }
  days(userId: string) {
    return Promise.resolve(
      [...this.rows]
        .filter(([k]) => k.startsWith(`${userId}|`))
        .map(([k, v]) => ({ ...v, reviews: this.reviews.get(k) ?? 0 })),
    );
  }
}

export class MemoryLearners implements LearnerStoreInterface {
  zones = new Map<string, string>();
  writes = 0;
  timeZone(userId: string) {
    return Promise.resolve(this.zones.get(userId) ?? null);
  }
  setTimeZone(userId: string, zone: string) {
    this.writes += 1;
    this.zones.set(userId, zone);
    return Promise.resolve();
  }
}

/** UTC-5 for "America/New_York", UTC otherwise; "Mars/Olympus" is not a zone. */
export class FakeClock implements LearnerClockInterface {
  constructor(public at: Instant = instant('2026-12-12T03:00:00Z')) {}
  now() {
    return this.at;
  }
  localDay(at: Instant, timeZone: string): IsoDate {
    const shift = timeZone === 'America/New_York' ? -5 : 0;
    return isoDate(new Date(Date.parse(at) + shift * 3_600_000).toISOString().slice(0, 10));
  }
  isTimeZone(zone: string) {
    return zone === 'UTC' || zone === 'America/New_York' || zone === 'Europe/London';
  }
}

describe('EarnXp', () => {
  it('adds XP on the learner’s local day; lessons count the day, checks do not', async () => {
    const activity = new MemoryActivity();
    const learners = new MemoryLearners();
    learners.zones.set('u', 'America/New_York');
    const earn = new EarnXp(activity, learners, new FakeClock());
    expect(await earn.run('u', 'lesson', 2)).toBe(20);
    expect(await earn.run('u', 'check')).toBe(5);
    expect(await activity.days('u')).toEqual([
      { day: '2026-12-11', xp: 25, streak: true, reviews: 0 },
    ]);
    const checksOnly = new MemoryActivity();
    await new EarnXp(checksOnly, learners, new FakeClock()).run('u', 'check');
    expect((await checksOnly.days('u'))[0]?.streak).toBe(false);
  });

  it('writes nothing for no XP, and uses UTC for a learner with no time zone', async () => {
    const activity = new MemoryActivity();
    const earn = new EarnXp(activity, new MemoryLearners(), new FakeClock());
    expect(await earn.run('u', 'lesson', 0)).toBe(0);
    expect(activity.writes).toBe(0);
    await earn.run('u', 'review_card', 3);
    expect(await activity.days('u')).toEqual([
      { day: '2026-12-12', xp: 3, streak: true, reviews: 3 },
    ]);
  });
});

describe('EarnXp, reviews', () => {
  it('counts reviewed cards on the learner’s day, apart from XP', async () => {
    const activity = new MemoryActivity();
    const learners = new MemoryLearners();
    learners.zones.set('u', 'America/New_York');
    const earn = new EarnXp(activity, learners, new FakeClock());
    await earn.run('u', 'review_card', 3);
    await earn.run('u', 'lesson');
    expect(await earn.reviewedToday('u')).toBe(3);
    expect(await activity.reviewsOn('u', isoDate('2026-12-11'))).toBe(3);
  });
});

describe('DescribeHabit', () => {
  it('derives streak, freezes, XP and level from activity days', async () => {
    const activity = new MemoryActivity();
    await activity.add('u', isoDate('2026-12-11'), 20, true);
    await activity.add('u', isoDate('2026-12-12'), 5, true);
    await activity.add('u', isoDate('2026-12-09'), 100, false);
    const habit = await new DescribeHabit(activity, new MemoryLearners(), new FakeClock()).run('u');
    expect(habit).toEqual({
      streak: 2,
      freezes: 1,
      activeToday: true,
      xp: 125,
      level: 2,
      floor: 100,
      next: 300,
      timeZone: null,
    });
  });
});

describe('SetTimeZone', () => {
  it('stores a real time zone once, and refuses anything else without storing it', async () => {
    const learners = new MemoryLearners();
    const set = new SetTimeZone(learners, new FakeClock());
    expect(await set.run('u', 'Europe/London')).toBe(true);
    expect(await set.run('u', 'Europe/London')).toBe(true);
    expect(learners.writes).toBe(1);
    for (const bad of ['Mars/Olympus', '', 'x'.repeat(300), 42, null]) {
      expect(await set.run('u', bad)).toBe(false);
    }
    expect(learners.zones.get('u')).toBe('Europe/London');
  });
});
