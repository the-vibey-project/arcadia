// Which achievements this browser has already celebrated. Achievements are derived on read and
// never stored, so "newly earned" is only knowable here: a device that has seen nothing records
// what is earned silently (no flood of celebrations after signing in), and only later ones
// celebrate. Kept per account, in localStorage.

export const seenKey = (userId: string): string => `arcadia:achievements:${userId}`;

/** What to celebrate now and what to remember. Something seen stays seen, so none repeats. */
export function newlyEarned(
  seen: readonly string[] | null,
  earned: readonly string[],
): { celebrate: string[]; remember: string[] } {
  if (seen === null) return { celebrate: [], remember: [...earned] };
  const known = new Set(seen);
  const celebrate = earned.filter((id) => !known.has(id));
  return { celebrate, remember: [...seen, ...celebrate] };
}

/**
 * Whether to ask /api/achievements after a HABIT_CHANGED event. A sync after page load earns
 * nothing new to celebrate, so it asks only to take this device's first baseline; anything else
 * (a lesson, a review, a challenge, a claim) may have earned one.
 */
export const shouldCheck = (kind: unknown, seen: readonly string[] | null): boolean =>
  kind !== 'sync' || seen === null;

/** canvas-confetti's options: a short burst, and nothing at all for reduced motion. */
export const CONFETTI_OPTIONS = {
  particleCount: 90,
  spread: 70,
  origin: { y: 0.7 },
  disableForReducedMotion: true,
} as const;
