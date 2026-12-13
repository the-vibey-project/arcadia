import { describe, expect, it } from 'vitest';
import { MAX_COMPLETIONS, ProgressPolicy, instant } from '../src/progress/progress-policy';

const policy = new ProgressPolicy();
const now = instant('2026-12-10T12:00:00.000Z');
const claim = (lessonId: string, completedAt = '2026-12-09T08:00:00.000Z') => ({
  lessonId,
  completedAt,
});

describe('instant', () => {
  it('gives every UTC instant milliseconds, so instants order as strings', () => {
    expect(instant('2026-12-10T05:00:00Z')).toBe('2026-12-10T05:00:00.000Z');
    expect(instant('2026-12-10T05:00:00.5Z')).toBe('2026-12-10T05:00:00.500Z');
    expect(instant('2026-12-10T05:00:00.123456789Z')).toBe('2026-12-10T05:00:00.123Z');
    expect(instant('2026-12-10T05:00:00Z') < instant('2026-12-10T05:00:00.001Z')).toBe(true);
  });

  it.each([
    '2026-12-10',
    '2026-12-10T05:00:00',
    '2026-12-10T05:00:00+01:00',
    '2026-13-10T05:00:00Z',
    '2026-12-10T24:00:00Z',
    '2026-12-10T05:00:00.Z',
    '2026-12-10T05:00:00.1234567890Z',
    'yesterday',
  ])('refuses %s', (value) => {
    expect(() => instant(value)).toThrow(RangeError);
  });
});

describe('ProgressPolicy.accept', () => {
  it('keeps well-formed claims, earliest first', () => {
    expect(
      policy.accept(
        [claim('b/c/two', '2026-12-09T09:00:00Z'), claim('b/c/one', '2026-12-09T08:00:00Z')],
        now,
      ),
    ).toEqual([
      { lessonId: 'b/c/one', completedAt: '2026-12-09T08:00:00.000Z' },
      { lessonId: 'b/c/two', completedAt: '2026-12-09T09:00:00.000Z' },
    ]);
  });

  it('drops lesson ids that are not book/chapter/lesson slugs', () => {
    const bad = [
      'b/c',
      'b/c/l/x',
      'B/c/l',
      'b//l',
      '-b/c/l',
      'b/c/l?x=1',
      `b/c/${'x'.repeat(240)}`,
    ];
    expect(policy.accept([...bad.map((id) => claim(id)), claim('b/c/ok-1')], now)).toEqual([
      { lessonId: 'b/c/ok-1', completedAt: '2026-12-09T08:00:00.000Z' },
    ]);
  });

  it('drops claims whose time is not a UTC instant', () => {
    expect(policy.accept([claim('b/c/l', 'last week')], now)).toEqual([]);
  });

  it('pulls a claim from the future back to now', () => {
    expect(policy.accept([claim('b/c/l', '2027-01-01T00:00:00Z')], now)).toEqual([
      { lessonId: 'b/c/l', completedAt: now },
    ]);
  });

  it('keeps one entry per lesson, the first finish', () => {
    expect(
      policy.accept(
        [
          claim('b/c/l', '2026-12-09T09:00:00Z'),
          claim('b/c/l', '2026-12-09T08:00:00Z'),
          claim('b/c/l', '2026-12-09T10:00:00Z'),
        ],
        now,
      ),
    ).toEqual([{ lessonId: 'b/c/l', completedAt: '2026-12-09T08:00:00.000Z' }]);
  });

  it(`stores at most ${MAX_COMPLETIONS} completions from one request`, () => {
    const many = Array.from({ length: MAX_COMPLETIONS + 5 }, (_, i) => claim(`b/c/l${i}`));
    expect(policy.accept(many, now)).toHaveLength(MAX_COMPLETIONS);
  });
});

describe('ProgressPolicy.merge', () => {
  it('unites two records, keeping each lesson’s earliest finish, ordered by time then id', () => {
    const account = policy.accept(
      [claim('b/c/a', '2026-12-01T00:00:00Z'), claim('b/c/b', '2026-12-05T00:00:00Z')],
      now,
    );
    const guest = policy.accept(
      [claim('b/c/b', '2026-12-03T00:00:00Z'), claim('b/c/c', '2026-12-01T00:00:00Z')],
      now,
    );
    expect(policy.merge(account, guest)).toEqual([
      { lessonId: 'b/c/a', completedAt: '2026-12-01T00:00:00.000Z' },
      { lessonId: 'b/c/c', completedAt: '2026-12-01T00:00:00.000Z' },
      { lessonId: 'b/c/b', completedAt: '2026-12-03T00:00:00.000Z' },
    ]);
  });
});
