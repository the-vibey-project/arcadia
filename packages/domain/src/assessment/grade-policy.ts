// The course grade (spec §2): assignments (each a quiz) 45%, final assessment 30%, weekly
// challenges 15%, in-lesson checks 10%; a pass at 70% with nothing missing. Assignments are
// weighted by their hours (Plan 6 ruling 5). A component with nothing in it (a course without
// assignments or checks) drops out and the other weights are rescaled.
import { CHALLENGES_TO_UNLOCK } from './assessment-policy';
import type {
  CourseGrade,
  GradeGap,
  GradeInput,
  GradeParts,
  GradePolicyInterface,
  Letter,
} from './interfaces/assessment.interface';

export const PASS_PERCENT = 70;
/** Each part's share of a course grade, in percent (the syllabus page shows them). */
export const GRADE_WEIGHTS = { assignments: 45, final: 30, challenges: 15, checks: 10 } as const;

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function letterOf(percent: number): Letter {
  if (percent >= 90) return 'A';
  if (percent >= 80) return 'B';
  if (percent >= PASS_PERCENT) return 'C';
  if (percent >= 60) return 'D';
  return 'F';
}

export class GradePolicy implements GradePolicyInterface {
  parts(input: GradeInput): GradeParts {
    const hours = input.assignments.reduce((sum, a) => sum + a.hours, 0);
    const earned = input.assignments.reduce((sum, a) => sum + a.hours * (a.best ?? 0), 0);
    return {
      assignments: hours > 0 ? earned / hours : null,
      final: input.final,
      challenges: input.challenges.length > 0 ? mean(input.challenges) : null,
      checks: input.checks.total > 0 ? (100 * input.checks.correct) / input.checks.total : null,
    };
  }

  of(input: GradeInput): CourseGrade {
    const part = this.parts(input);
    // The final always counts (0 before an attempt); an empty part drops out and the rest rescale.
    const weighted: [number, number][] = [[GRADE_WEIGHTS.final, part.final ?? 0]];
    if (part.assignments !== null) weighted.push([GRADE_WEIGHTS.assignments, part.assignments]);
    if (part.challenges !== null) weighted.push([GRADE_WEIGHTS.challenges, part.challenges]);
    if (part.checks !== null) weighted.push([GRADE_WEIGHTS.checks, part.checks]);
    const weight = weighted.reduce((sum, [w]) => sum + w, 0);
    const raw = weighted.reduce((sum, [w, score]) => sum + w * score, 0) / weight;
    const percent = Math.round(raw * 10 + 1e-9) / 10;

    const gaps: GradeGap[] = [];
    if (input.lessonsDone < input.lessonsTotal) gaps.push('lessons');
    if (input.assignments.some((a) => !a.submitted)) gaps.push('assignments_unsubmitted');
    if (input.final === null) gaps.push('final');
    if (input.challenges.length < CHALLENGES_TO_UNLOCK) gaps.push('challenges');

    const letter = letterOf(percent);
    return { percent, letter, passed: percent >= PASS_PERCENT && gaps.length === 0, gaps };
  }
}
