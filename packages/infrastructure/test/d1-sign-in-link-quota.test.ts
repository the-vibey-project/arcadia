import { describe, expect, it } from 'vitest';
import { isoDate } from '@arcadia/domain';
import { D1SignInLinkQuota } from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const day = isoDate('2026-12-12');
const keys = [
  { key: 'all', limit: 4 },
  { key: 'to:a', limit: 2 },
];

describe('D1SignInLinkQuota', () => {
  it('counts every key until one reaches its limit', async () => {
    const d1 = new SqliteD1();
    const quota = new D1SignInLinkQuota(d1);
    expect(await quota.take(day, keys)).toBe(true);
    expect(await quota.take(day, keys)).toBe(true);
    expect(await quota.take(day, keys)).toBe(false);
    // The refusal above still counted "all" (an attempt is an attempt): 3 of 4 used.
    expect(
      await quota.take(day, [
        { key: 'all', limit: 4 },
        { key: 'to:b', limit: 2 },
      ]),
    ).toBe(true);
    expect(await quota.take(day, [{ key: 'all', limit: 4 }])).toBe(false);
  });

  it('starts each day fresh and clears earlier days', async () => {
    const d1 = new SqliteD1();
    const quota = new D1SignInLinkQuota(d1);
    await quota.take(isoDate('2026-12-11'), keys);
    await quota.take(isoDate('2026-12-11'), keys);
    expect(await quota.take(day, keys)).toBe(true);
    const days = d1.db.prepare('select distinct day from sign_in_link_day').all();
    expect(days).toEqual([{ day: '2026-12-12' }]);
  });
});
