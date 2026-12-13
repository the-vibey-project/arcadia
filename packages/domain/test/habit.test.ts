import { describe, expect, it } from 'vitest';
import {
  DAYS_PER_FREEZE,
  LevelCurve,
  MAX_FREEZES,
  STARTING_FREEZES,
  StreakCalculator,
  XpRules,
  addDays,
  isReviewRating,
  isoDate,
  type IsoDate,
} from '../src';

const today = isoDate('2026-12-20');
const ago = (n: number) => addDays(today, -n);
const run = (...daysAgo: number[]) => new StreakCalculator().compute(daysAgo.map(ago), today);
const span = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe('addDays', () => {
  it('crosses months, years and leap days', () => {
    expect(addDays(isoDate('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addDays(isoDate('2028-03-01'), -1)).toBe('2028-02-29');
    expect(addDays(isoDate('2026-01-01'), 0)).toBe('2026-01-01');
  });
});

describe('StreakCalculator.best', () => {
  const calc = new StreakCalculator();
  const run = (start: string, n: number) =>
    Array.from({ length: n }, (_, i) => addDays(start as IsoDate, i));
  /** The best streak by brute force: compute on every active day, keep the largest. */
  const replay = (days: IsoDate[]) => Math.max(0, ...days.map((d) => calc.compute(days, d).streak));
  const cases: [string, IsoDate[], number][] = [
    ['nothing', [], 0],
    ['7 days in a row', run('2026-01-01', 7), 7],
    [
      '3 days, a missed day a freeze covers, 4 days',
      [...run('2026-01-01', 3), ...run('2026-01-05', 4)],
      7,
    ],
    ['4 days, 3 missed, 4 days', [...run('2026-01-01', 4), ...run('2026-01-08', 4)], 4],
    ['100 days in a row', run('2026-01-01', 100), 100],
    [
      'out of order, with repeats',
      ['2026-01-03', '2026-01-01', '2026-01-02', '2026-01-02'] as IsoDate[],
      3,
    ],
  ];
  for (const [name, days, best] of cases) {
    it(`finds the longest streak ever: ${name}`, () => {
      expect(calc.best(days)).toBe(best);
      expect(calc.best(days)).toBe(replay(days));
    });
  }
});

describe('StreakCalculator', () => {
  it('starts every learner with one freeze and no streak', () => {
    expect(STARTING_FREEZES).toBe(1);
    expect(run()).toEqual({ streak: 0, freezes: 1, activeToday: false });
  });

  it('counts consecutive days ending today', () => {
    expect(run(1, 0)).toEqual({ streak: 2, freezes: 1, activeToday: true });
  });

  it('keeps yesterday’s streak while today is still open', () => {
    expect(run(1)).toEqual({ streak: 1, freezes: 1, activeToday: false });
  });

  it('spends a freeze on a missed day and keeps the streak', () => {
    expect(run(4, 3, 2)).toEqual({ streak: 3, freezes: 0, activeToday: false });
  });

  it('resets the streak when a missed day finds no freeze', () => {
    expect(run(5, 4, 3)).toEqual({ streak: 0, freezes: 0, activeToday: false });
  });

  it('earns a freeze every 7 streak days and holds at most 2', () => {
    expect(DAYS_PER_FREEZE).toBe(7);
    expect(MAX_FREEZES).toBe(2);
    expect(run(...span(6, 0))).toEqual({ streak: 7, freezes: 2, activeToday: true });
    expect(run(...span(13, 0)).freezes).toBe(2);
  });

  it('carries a long streak across two missed days on two freezes', () => {
    // 7 days earn the second freeze, two missed days spend both, today makes 8.
    expect(run(...span(9, 3), 0)).toEqual({ streak: 8, freezes: 0, activeToday: true });
  });

  it('ignores duplicates and order (the same local date twice counts once)', () => {
    const days = [ago(0), ago(2), ago(1), ago(0), ago(1)];
    expect(new StreakCalculator().compute(days, today)).toEqual(run(2, 1, 0));
  });

  it('ignores activity dated after today', () => {
    expect(new StreakCalculator().compute([addDays(today, 1)], today)).toEqual(run());
  });
});

describe('XpRules', () => {
  it('awards 10 a lesson, 5 a first-attempt correct check and 1 a reviewed card', () => {
    const rules = new XpRules();
    expect(rules.award('lesson')).toBe(10);
    expect(rules.award('check')).toBe(5);
    expect(rules.award('review_card', 7)).toBe(7);
    expect(rules.award('lesson', 0)).toBe(0);
  });
});

describe('LevelCurve', () => {
  it('needs 50 × L × (L − 1) XP for level L', () => {
    const curve = new LevelCurve();
    expect(curve.levelOf(0)).toEqual({ level: 1, floor: 0, next: 100 });
    expect(curve.levelOf(99).level).toBe(1);
    expect(curve.levelOf(100)).toEqual({ level: 2, floor: 100, next: 300 });
    expect(curve.levelOf(1000)).toEqual({ level: 5, floor: 1000, next: 1500 });
    expect(curve.levelOf(-5).level).toBe(1);
  });
});

describe('isReviewRating', () => {
  it('accepts Again, Hard, Good and Easy (1 to 4) only', () => {
    expect([1, 2, 3, 4].every(isReviewRating)).toBe(true);
    expect([0, 5, 2.5, '3', null].some(isReviewRating)).toBe(false);
  });
});

describe('XP for assessments', () => {
  it('awards 30 for a weekly challenge and 100 for a final assessment', () => {
    const rules = new XpRules();
    expect(rules.award('challenge')).toBe(30);
    expect(rules.award('final_assessment')).toBe(100);
  });
});
