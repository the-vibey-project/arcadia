// Levels: reaching level L takes 50 × L × (L − 1) XP in total (L2 at 100, L3 at 300, L4 at
// 600, L5 at 1,000), so each level asks 100 XP more than the one before.
import type { Level, LevelCurveInterface } from './interfaces/habit.interface';

const floorOf = (level: number) => 50 * level * (level - 1);

export class LevelCurve implements LevelCurveInterface {
  levelOf(totalXp: number): Level {
    let level = 1;
    while (floorOf(level + 1) <= totalXp) level += 1;
    return { level, floor: floorOf(level), next: floorOf(level + 1) };
  }
}
