import { describe, expect, it } from 'vitest';
import { CONFETTI_OPTIONS, newlyEarned, seenKey, shouldCheck } from '../lib/achievement-seen';

describe('newlyEarned', () => {
  it('records silently on a device that has seen nothing, then celebrates only new ones', () => {
    expect(newlyEarned(null, ['first-lesson', 'streak-7'])).toEqual({
      celebrate: [],
      remember: ['first-lesson', 'streak-7'],
    });
    expect(newlyEarned(['first-lesson'], ['first-lesson', 'first-chapter'])).toEqual({
      celebrate: ['first-chapter'],
      remember: ['first-lesson', 'first-chapter'],
    });
    expect(newlyEarned(['first-lesson'], ['first-lesson'])).toEqual({
      celebrate: [],
      remember: ['first-lesson'],
    });
  });

  it('keeps what was seen when an achievement is no longer earned, so it never celebrates twice', () => {
    expect(newlyEarned(['first-lesson', 'first-chapter'], ['first-lesson'])).toEqual({
      celebrate: [],
      remember: ['first-lesson', 'first-chapter'],
    });
  });

  it('keys the seen list by account', () => {
    expect(seenKey('u1')).toBe('arcadia:achievements:u1');
  });
});

describe('shouldCheck', () => {
  it('asks after something that may earn one, but after a page-load sync only for a first baseline', () => {
    expect(shouldCheck('earned', ['first-lesson'])).toBe(true);
    expect(shouldCheck(undefined, ['first-lesson'])).toBe(true);
    expect(shouldCheck('sync', ['first-lesson'])).toBe(false);
    expect(shouldCheck('sync', [])).toBe(false);
    expect(shouldCheck('sync', null)).toBe(true);
  });
});

describe('the celebration', () => {
  it('never animates for reduced motion', () => {
    expect(CONFETTI_OPTIONS.disableForReducedMotion).toBe(true);
  });
});
