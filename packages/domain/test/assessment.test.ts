import { describe, expect, it } from 'vitest';
import {
  AssessmentPolicy,
  CHALLENGE_MIN,
  CHALLENGE_SPAN_DAYS,
  CHALLENGE_SIZE,
  CHALLENGE_WINDOW_DAYS,
  CHALLENGES_TO_UNLOCK,
  GRADE_WEIGHTS,
  CertificateName,
  ChallengePolicy,
  FINAL_MAX_ITEMS,
  FINAL_MIN_ITEMS_FOR_CREDIT,
  GradePolicy,
  IsoWeek,
  PASS_PERCENT,
  RETAKE_HOURS,
  SeededOrder,
  fingerprint,
  fnv1a,
  instant,
  isoDate,
  type GradeInput,
} from '../src';

describe('IsoWeek', () => {
  const week = new IsoWeek();
  it('names the ISO week of a day, across year ends', () => {
    expect(week.of(isoDate('2026-12-12'))).toBe('2026-W50');
    expect(week.of(isoDate('2027-01-01'))).toBe('2026-W53');
    expect(week.of(isoDate('2024-12-30'))).toBe('2025-W01');
    expect(week.of(isoDate('2026-01-05'))).toBe('2026-W02');
  });
});

describe('SeededOrder', () => {
  const order = new SeededOrder();
  const items = Array.from({ length: 10 }, (_, i) => i);
  it('is deterministic, a permutation, and depends on the seed', () => {
    const a = order.order(items, 'a');
    expect(order.order(items, 'a')).toEqual(a);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
    expect(order.order(items, 'b')).not.toEqual(a);
    expect(order.order([], 'a')).toEqual([]);
  });
});

describe('ChallengePolicy', () => {
  const policy = new ChallengePolicy();
  const pool = (n: number, books: readonly string[]) =>
    Array.from({ length: n }, (_, i) => {
      const book = books[i % books.length] as string;
      return { id: `${book}/l#${String(i)}`, book };
    });

  it('has the spec sizes', () => {
    expect([CHALLENGE_SIZE, CHALLENGE_MIN, CHALLENGE_WINDOW_DAYS]).toEqual([10, 5, 28]);
  });

  it('needs at least five checks', () => {
    expect(policy.pick(pool(4, ['a']), 's')).toEqual([]);
    expect(policy.pick(pool(6, ['a']), 's')).toHaveLength(6);
  });

  it('serves ten, interleaving books while both have items', () => {
    const picked = policy.pick(pool(30, ['a', 'b']), 'seed');
    expect(picked).toHaveLength(10);
    const books = picked.map((id) => id.split('/')[0]);
    for (let i = 1; i < books.length; i++) expect(books[i]).not.toBe(books[i - 1]);
    expect(new Set(picked).size).toBe(10);
  });

  it('runs on with one book once the other is spent', () => {
    const lopsided = [...pool(2, ['b']), ...pool(12, ['a'])];
    const picked = policy.pick(lopsided, 'x');
    expect(picked).toHaveLength(10);
    expect(picked.filter((id) => id.startsWith('b/'))).toHaveLength(2);
  });

  it('names the books and scores', () => {
    expect(policy.books(['b/x#1', 'a/y#0', 'b/z#2'])).toEqual(['a', 'b']);
    expect(policy.score(7, 10)).toBe(70);
    expect(policy.score(2, 3)).toBe(67);
    expect(policy.score(0, 0)).toBe(0);
  });
});

describe('AssessmentPolicy', () => {
  const policy = new AssessmentPolicy();
  const now = instant('2026-12-12T12:00:00.000Z');
  const ago = (h: number) => instant(new Date(Date.parse(now) - h * 3_600_000).toISOString());

  it('has the spec sizes', () => {
    expect([
      FINAL_MAX_ITEMS,
      FINAL_MIN_ITEMS_FOR_CREDIT,
      CHALLENGES_TO_UNLOCK,
      RETAKE_HOURS,
    ]).toEqual([40, 25, 3, 24]);
  });

  it('locks until every lesson and three challenges', () => {
    expect(
      policy.gate({
        lessonsTotal: 5,
        lessonsDone: 4,
        challenges: 2,
        lastAttemptAt: null,
        firstChallengeAt: null,
        now,
      }),
    ).toEqual({ status: 'locked', lessonsLeft: 1, challengesLeft: 1 });
    expect(
      policy.gate({
        lessonsTotal: 5,
        lessonsDone: 6,
        challenges: 9,
        lastAttemptAt: null,
        firstChallengeAt: ago(400),
        now,
      }),
    ).toEqual({ status: 'open' });
  });

  it('opens no sooner than 14 days after the first counted challenge', () => {
    expect(CHALLENGE_SPAN_DAYS).toBe(14);
    const base = { lessonsTotal: 2, lessonsDone: 2, challenges: 3, lastAttemptAt: null, now };
    expect(policy.gate({ ...base, firstChallengeAt: ago(13 * 24) })).toEqual({
      status: 'locked',
      lessonsLeft: 0,
      challengesLeft: 0,
      opensAt: instant('2026-12-13T12:00:00.000Z'),
    });
    expect(policy.gate({ ...base, firstChallengeAt: ago(14 * 24) })).toEqual({ status: 'open' });
    expect(policy.gate({ ...base, challenges: 2, firstChallengeAt: ago(30 * 24) })).toEqual({
      status: 'locked',
      lessonsLeft: 0,
      challengesLeft: 1,
    });
  });

  it('allows one attempt every 24 hours', () => {
    const base = {
      lessonsTotal: 2,
      lessonsDone: 2,
      challenges: 3,
      firstChallengeAt: ago(400),
      now,
    };
    expect(policy.gate({ ...base, lastAttemptAt: ago(23) })).toEqual({
      status: 'wait',
      until: instant('2026-12-12T13:00:00.000Z'),
    });
    expect(policy.gate({ ...base, lastAttemptAt: ago(24) })).toEqual({ status: 'open' });
  });
});

describe('GradePolicy', () => {
  const policy = new GradePolicy();
  const done = { lessonsDone: 3, lessonsTotal: 3 };
  const full: GradeInput = {
    assignments: [{ id: 'x', hours: 2, best: 100, submitted: true }],
    final: 100,
    challenges: [100, 100, 100],
    checks: { correct: 10, total: 10 },
    ...done,
  };

  it('passes at 70 with nothing missing', () => {
    expect(PASS_PERCENT).toBe(70);
    expect(policy.of(full)).toEqual({ percent: 100, letter: 'A', passed: true, gaps: [] });
  });

  it('weights assignments 45, final 30, challenges 15, checks 10', () => {
    const grade = policy.of({
      ...full,
      assignments: [{ id: 'x', hours: 2, best: 60, submitted: true }],
      final: 80,
      challenges: [90, 90, 90],
      checks: { correct: 5, total: 10 },
    });
    expect(grade).toEqual({ percent: 69.5, letter: 'D', passed: false, gaps: [] });
  });

  it('reports each part, null where a part has nothing in it', () => {
    expect(
      policy.parts({
        ...full,
        assignments: [
          { id: 'a', hours: 1, best: 100, submitted: true },
          { id: 'b', hours: 3, best: null, submitted: true },
        ],
        final: null,
        challenges: [60, 90],
        checks: { correct: 3, total: 4 },
      }),
    ).toEqual({ assignments: 25, final: null, challenges: 75, checks: 75 });
    expect(
      policy.parts({ ...full, assignments: [], challenges: [], checks: { correct: 0, total: 0 } }),
    ).toEqual({
      assignments: null,
      final: 100,
      challenges: null,
      checks: null,
    });
  });

  it('weights assignments by hours', () => {
    const grade = policy.of({
      ...full,
      assignments: [
        { id: 'a', hours: 1, best: 100, submitted: true },
        { id: 'b', hours: 3, best: 0, submitted: true },
      ],
    });
    expect(grade.percent).toBe(66.3);
  });

  it('rescales when a course has no assignments', () => {
    const grade = policy.of({
      ...full,
      assignments: [],
      final: 80,
      challenges: [80, 80, 80],
      checks: { correct: 10, total: 10 },
    });
    expect(grade.percent).toBe(83.6);
    expect(grade.letter).toBe('B');
  });

  it('names every gap and never passes with one', () => {
    const grade = policy.of({
      assignments: [
        { id: 'a', hours: 1, best: 80, submitted: true },
        { id: 'b', hours: 1, best: null, submitted: false },
      ],
      final: null,
      challenges: [100, 100],
      checks: { correct: 0, total: 0 },
      lessonsDone: 1,
      lessonsTotal: 3,
    });
    expect(grade.passed).toBe(false);
    expect(grade.gaps).toEqual(['lessons', 'assignments_unsubmitted', 'final', 'challenges']);
    expect(grade.letter).toBe('F');
    const untaken = policy.of({
      ...full,
      assignments: [{ id: 'a', hours: 1, best: null, submitted: false }],
    });
    expect(untaken.gaps).toEqual(['assignments_unsubmitted']);
    expect(untaken.passed).toBe(false);
    const noChallenges = policy.of({ ...full, challenges: [] });
    expect(noChallenges.gaps).toEqual(['challenges']);
    expect(noChallenges.percent).toBe(100);
  });

  it('letters C and the edges', () => {
    const at = (final: number) =>
      policy.of({
        ...full,
        assignments: [],
        challenges: [final, final, final],
        final,
        checks: { correct: 0, total: 0 },
      });
    expect(at(75).letter).toBe('C');
    expect(at(85).letter).toBe('B');
    expect(at(90).letter).toBe('A');
  });
});

describe('CertificateName', () => {
  const name = new CertificateName();
  it('tidies a name and refuses what cannot be printed', () => {
    expect(name.clean('  Ada   Lovelace ')).toBe('Ada Lovelace');
    expect(name.clean('Zoë O’Brien-Ng')).toBe('Zoë O’Brien-Ng');
    expect(name.clean('')).toBeNull();
    expect(name.clean('   ')).toBeNull();
    expect(name.clean('<b>x</b>')).toBeNull();
    expect(name.clean('a\u0007b')).toBeNull();
    expect(name.clean('x'.repeat(81))).toBeNull();
    expect(name.clean('x'.repeat(80))).toHaveLength(80);
    expect(name.clean(42)).toBeNull();
  });
});

describe('fingerprint', () => {
  it('is FNV-1a as 8 hex digits, stable across runs', () => {
    expect(fingerprint('')).toBe('811c9dc5');
    expect(fingerprint('a')).toBe(fnv1a('a').toString(16).padStart(8, '0'));
    expect(fingerprint('a')).not.toBe(fingerprint('b'));
  });
});

describe('GRADE_WEIGHTS', () => {
  it('are the published shares of a course grade, adding to 100', () => {
    expect(GRADE_WEIGHTS).toEqual({ assignments: 45, final: 30, challenges: 15, checks: 10 });
    expect(Object.values(GRADE_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
});
