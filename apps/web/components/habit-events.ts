// "Your XP or streak may have changed": the progress sync and the review screen announce it,
// the header's habit chip listens and asks /api/habit again. The detail says why: 'sync' after
// a page load brought the account's record in, 'earned' after the learner did something.
export const HABIT_CHANGED = 'arcadia:habit';

export type HabitChange = 'earned' | 'sync';

export const habitChanged = (kind: HabitChange = 'earned'): void => {
  window.dispatchEvent(new CustomEvent<HabitChange>(HABIT_CHANGED, { detail: kind }));
};
