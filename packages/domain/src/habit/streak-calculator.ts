// The streak, worked out from the days a learner was active (their own local dates). Freezes
// are derived the same way, never stored: every learner starts with one, earns one per 7
// streak days and holds at most 2; a missed day spends one automatically, and only a missed
// day with none left resets the streak. Today never breaks a streak: it is still open.
import { addDays, type IsoDate } from '../shared/iso-date';
import type { StreakCalculatorInterface, StreakState } from './interfaces/habit.interface';

export const STARTING_FREEZES = 1;
export const MAX_FREEZES = 2;
export const DAYS_PER_FREEZE = 7;

export class StreakCalculator implements StreakCalculatorInterface {
  compute(activeDays: readonly IsoDate[], today: IsoDate): StreakState {
    const active = new Set(activeDays.filter((day) => day <= today));
    const first = [...active].sort()[0];
    let streak = 0;
    let freezes = STARTING_FREEZES;
    const count = () => {
      streak += 1;
      if (streak % DAYS_PER_FREEZE === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
    };
    for (let day = first; day !== undefined && day < today; day = addDays(day, 1)) {
      if (active.has(day)) count();
      else if (streak > 0 && freezes > 0) freezes -= 1;
      else streak = 0;
    }
    const activeToday = active.has(today);
    if (activeToday) count();
    return { streak, freezes, activeToday };
  }

  /**
   * The longest streak ever reached, freezes applied as `compute` applies them: one pass over
   * the days, where asking `compute` on each day would take a pass per day.
   */
  best(activeDays: readonly IsoDate[]): number {
    const active = new Set(activeDays);
    const days = [...active].sort();
    const last = days[days.length - 1];
    let streak = 0;
    let freezes = STARTING_FREEZES;
    let best = 0;
    for (let day = days[0]; day !== undefined && day <= (last as IsoDate); day = addDays(day, 1)) {
      if (active.has(day)) {
        streak += 1;
        if (streak % DAYS_PER_FREEZE === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
        best = Math.max(best, streak);
      } else if (streak > 0 && freezes > 0) freezes -= 1;
      else streak = 0;
    }
    return best;
  }
}
