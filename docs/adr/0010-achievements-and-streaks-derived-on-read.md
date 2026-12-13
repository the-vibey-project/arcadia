# ADR 0010: Achievements and streaks derived on every read, never stored

- **Status:** Accepted. **Date:** 2026-12-11

## Context

The habit loop has a daily streak with freezes, and about a dozen achievements. The plan's
first data model gave them their own D1 tables (`xp_event`, `streak`, `achievement`). Stored
counters can drift out of step with what a learner actually did, and every change to them costs
a D1 write against the free plan's 100,000 a day.

## Decision

- **The streak is worked out from active days on every read.** XP lands on the learner's local
  day in D1's `activity_day` (time zone from the browser, kept in `learner`; an unknown zone
  counts as UTC). `StreakCalculator` (`packages/domain/src/habit/streak-calculator.ts`) replays
  those days:
  - every learner starts with one freeze, earns one per 7 streak days, and holds at most 2;
  - a missed day spends a freeze automatically; only a missed day with none left resets it;
  - today never breaks a streak: it is still open.
- **Freezes are derived, not stored.** No table holds a streak or a freeze count (M5 Plan 4,
  ruling 1: "Nothing can drift out of step, and no write is spent on freezes").
- **Twelve achievements** (`ACHIEVEMENTS`, `AchievementRules` in
  `packages/domain/src/habit/achievement-rules.ts`) are decided on every read from
  `lesson_progress`, `activity_day` (the best streak, freezes applied, and the reviews),
  `assessment_attempt` and `certificate`. `/api/achievements` makes three D1 reads. There is no
  achievements table and no migration.
- **The browser remembers what it has celebrated**, in `localStorage` under
  `arcadia:achievements:<userId>` (`apps/web/lib/achievement-seen.ts`). A device that has seen
  none records the ones already held silently, so only later ones celebrate. The celebration
  loads `canvas-confetti` by `import()`, and never for reduced motion.

## Consequences

- Changing a rule (freeze count, an achievement threshold) changes every learner's result at
  once, with no data to fix.
- Reads do the work. `StreakCalculator.best` walks the sorted days once (O(n)); calling
  `compute` once per day would be O(n²) over a learner's whole history, too slow inside 10 ms.
- The celebration fetches achievements only after a `HABIT_CHANGED` that may have earned one; a
  page-load sync fetches only to take a device's first baseline.
- A first-attempt correct check earns XP but does not count the day for the streak.

## Alternatives considered

- **Stored `streak` and `achievement` tables**, as the plan's first data model listed. Not
  built.
