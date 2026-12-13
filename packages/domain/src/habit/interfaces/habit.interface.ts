import type { IsoDate } from '../../shared/iso-date';

/** What earns XP. */
export type XpEvent =
  'lesson' | 'check' | 'review_card' | 'assignment' | 'challenge' | 'final_assessment';

/** Again, Hard, Good, Easy. */
export type ReviewRating = 1 | 2 | 3 | 4;

export interface StreakState {
  /** Consecutive days with activity, carried across missed days by freezes. */
  readonly streak: number;
  /** Freezes held now. */
  readonly freezes: number;
  /** Whether today already counts. */
  readonly activeToday: boolean;
}

export interface StreakCalculatorInterface {
  compute(activeDays: readonly IsoDate[], today: IsoDate): StreakState;
  /** The longest streak ever reached. */
  best(activeDays: readonly IsoDate[]): number;
}

export interface XpRulesInterface {
  award(event: XpEvent, count?: number): number;
}

export interface Level {
  readonly level: number;
  /** Total XP at which this level starts. */
  readonly floor: number;
  /** Total XP at which the next level starts. */
  readonly next: number;
}

export interface LevelCurveInterface {
  levelOf(totalXp: number): Level;
}
