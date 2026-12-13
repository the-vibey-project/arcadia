import { describe, expect, it } from 'vitest';
import { ALERT_AT, METERS, UsagePolicy, instant, type Usage } from '../src';

const quiet: Usage = { requests: 0, d1Reads: 0, d1Writes: 0, neurons: 0, r2Bytes: 0 };
const policy = new UsagePolicy();

describe('METERS', () => {
  it("holds the account's free-plan limits and alerts at 70%", () => {
    expect(ALERT_AT).toBe(0.7);
    expect(Object.fromEntries(Object.entries(METERS).map(([k, m]) => [k, m.limit]))).toEqual({
      requests: 100_000,
      d1Reads: 5_000_000,
      d1Writes: 100_000,
      neurons: 10_000,
      r2Bytes: 10_000_000_000,
    });
  });
});

describe('UsagePolicy.over', () => {
  it('names the meters at 70% of their limit or more, with their share', () => {
    expect(policy.over(quiet)).toEqual([]);
    expect(policy.over({ ...quiet, neurons: 7_000, requests: 69_999 })).toEqual([
      { meter: 'neurons', used: 7_000, limit: 10_000, percent: 70 },
    ]);
    expect(policy.over({ ...quiet, d1Reads: 6_000_000 })).toEqual([
      { meter: 'd1Reads', used: 6_000_000, limit: 5_000_000, percent: 120 },
    ]);
  });
});

describe('UsagePolicy.alertDue', () => {
  const now = instant('2026-12-12T15:00:00.000Z');

  it('is due when never sent, or last sent on an earlier UTC day', () => {
    expect(policy.alertDue(null, now)).toBe(true);
    expect(policy.alertDue(instant('2026-12-11T23:59:59.000Z'), now)).toBe(true);
  });

  it('is not due twice on the same UTC day', () => {
    expect(policy.alertDue(instant('2026-12-12T00:00:00.000Z'), now)).toBe(false);
  });
});

describe('UsagePolicy.weeklyDue', () => {
  const monday = instant('2026-12-14T08:00:00.000Z');

  it('is due on a Monday (UTC) when not yet sent that day', () => {
    expect(policy.weeklyDue(null, monday)).toBe(true);
    expect(policy.weeklyDue(instant('2026-12-07T08:00:00.000Z'), monday)).toBe(true);
    expect(policy.weeklyDue(instant('2026-12-14T00:00:01.000Z'), monday)).toBe(false);
  });

  it('is never due on another day', () => {
    expect(policy.weeklyDue(null, instant('2026-12-13T23:00:00.000Z'))).toBe(false);
  });
});

describe('UsagePolicy.busiest', () => {
  it("keeps each meter's highest day, and a quiet week is all zeros", () => {
    expect(
      policy.busiest([
        { ...quiet, requests: 22_027, neurons: 5_496 },
        { ...quiet, requests: 14_201, d1Reads: 64_672, r2Bytes: 1_293_701_166 },
      ]),
    ).toEqual({
      requests: 22_027,
      d1Reads: 64_672,
      d1Writes: 0,
      neurons: 5_496,
      r2Bytes: 1_293_701_166,
    });
    expect(policy.busiest([])).toEqual(quiet);
  });
});
