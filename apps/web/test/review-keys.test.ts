import { describe, expect, it } from 'vitest';
import { reviewKey } from '../components/review-keys';

const key = (key: string, more: Partial<Parameters<typeof reviewKey>[0]> = {}) =>
  reviewKey(
    { key, repeat: false, metaKey: false, ctrlKey: false, altKey: false, target: null, ...more },
    false,
  );

const inside = (selector: string) => ({
  closest: (s: string) => (s.includes(selector) ? {} : null),
});

describe('reviewKey', () => {
  it('reveals on space or Enter, and rates with 1 to 4 once revealed', () => {
    expect(key(' ')).toBe('reveal');
    expect(key('Enter')).toBe('reveal');
    expect(
      reviewKey(
        { key: '3', repeat: false, metaKey: false, ctrlKey: false, altKey: false, target: null },
        true,
      ),
    ).toBe(3);
    expect(key('3')).toBeNull();
  });

  it('leaves a held key, a shortcut and a focused control alone', () => {
    expect(key(' ', { repeat: true })).toBeNull();
    expect(key(' ', { metaKey: true })).toBeNull();
    for (const control of ['a', 'button', 'input', 'textarea', 'select', 'summary']) {
      expect(key('Enter', { target: inside(control) }), control).toBeNull();
    }
    expect(key('Enter', { target: { closest: () => null } })).toBe('reveal');
  });
});
