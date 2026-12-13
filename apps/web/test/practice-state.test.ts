import { describe, expect, it } from 'vitest';
import { select, submit } from '../lib/practice-state';

describe('practice check state', () => {
  it('selecting a choice sends nothing and locks nothing', () => {
    // Arrow keys move a radio group's selection: that must not count as an answer.
    expect(select({}, 2)).toEqual({ selected: 2 });
    expect(select({ selected: 2 }, 3)).toEqual({ selected: 3 });
  });

  it('checks the selected choice once, and locks it', () => {
    expect(submit({})).toEqual({ state: {} });
    expect(submit({ selected: 1 })).toEqual({
      state: { selected: 1, chosen: 1, pending: true },
      choice: 1,
    });
    const locked = { selected: 1, chosen: 1, pending: true };
    expect(submit(locked)).toEqual({ state: locked });
    expect(select(locked, 0)).toBe(locked);
  });

  it('lets a learner try again after a failed check', () => {
    const failed = { selected: 1, error: "Couldn't check that answer. Try again." };
    expect(select(failed, 0)).toEqual({ selected: 0 });
    expect(submit(failed).choice).toBe(1);
  });
});
