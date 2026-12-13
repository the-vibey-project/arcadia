// What the /account progress panel shows, worked out from what its APIs return: how far into
// the current level the learner is, a course's finished lessons, and a course grade's label.
import { LevelCurve, type GradeGap, type Letter } from '@arcadia/domain';

export interface LevelProgress {
  readonly level: number;
  /** XP earned since this level began. */
  readonly into: number;
  /** XP this level spans. */
  readonly span: number;
  readonly toNext: number;
  /** 0 to 100, whole. */
  readonly percent: number;
}

export function levelProgress(xp: number): LevelProgress {
  const { level, floor, next } = new LevelCurve().levelOf(xp);
  const into = xp - floor;
  const span = next - floor;
  return { level, into, span, toNext: next - xp, percent: Math.floor((into / span) * 100) };
}

export function lessonsDone(
  completed: ReadonlySet<string>,
  lessonIds: readonly string[],
): { done: number; total: number } {
  return { done: lessonIds.filter((id) => completed.has(id)).length, total: lessonIds.length };
}

export function gradeLabel(grade: {
  readonly percent: number;
  readonly letter: Letter;
  readonly gaps: readonly GradeGap[];
}): string {
  return grade.gaps.length > 0 ? 'No grade yet' : `${grade.letter} · ${String(grade.percent)}%`;
}
