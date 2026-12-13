// What a course's syllabus page says (app/courses/[book]/syllabus): its weeks from the catalog,
// and the rules the site enforces, read from the domain so the page can never promise one thing
// while GradePolicy and AssessmentPolicy do another.
import {
  CHALLENGE_SPAN_DAYS,
  CHALLENGES_TO_UNLOCK,
  FINAL_MAX_ITEMS,
  GRADE_WEIGHTS,
  PASS_PERCENT,
  RETAKE_HOURS,
} from '@arcadia/domain';
import { assignmentHref } from './assignment-view';
import type { SiteBook } from './catalog-types';

export interface SyllabusWeek {
  readonly week: number;
  readonly title: string;
  readonly lessons: number;
  readonly reading: string;
  readonly quizzes: readonly {
    readonly title: string;
    readonly hours: number;
    readonly href: string;
  }[];
}

/** Reading time as a person says it: minutes under an hour, then to the nearest half hour. */
export function readingTime(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.round(minutes / 30) / 2;
  return `about ${String(hours)} ${hours === 1 ? 'hour' : 'hours'}`;
}

export function syllabusWeeks(book: SiteBook): SyllabusWeek[] {
  const quiz = new Map(book.assignments.map((a) => [a.id, a]));
  return (book.syllabus?.units ?? []).map((u) => ({
    week: u.week,
    title: u.title,
    lessons: u.lessons,
    reading: readingTime(u.minutes),
    quizzes: u.quizzes.flatMap((id) => {
      const a = quiz.get(id);
      return a ? [{ title: a.title, hours: a.hours, href: assignmentHref(a.id) }] : [];
    }),
  }));
}

/** The course grade's parts, as GradePolicy weighs them. */
export const GRADING: readonly {
  readonly part: string;
  readonly percent: number;
  readonly what: string;
}[] = [
  {
    part: 'Quizzes',
    percent: GRADE_WEIGHTS.assignments,
    what: 'One each week, scored the moment you send it; your best score counts, weighted by its hours.',
  },
  {
    part: 'Final assessment',
    percent: GRADE_WEIGHTS.final,
    what: 'Questions drawn from the whole course; your best score counts.',
  },
  {
    part: 'Weekly challenges',
    percent: GRADE_WEIGHTS.challenges,
    what: 'Up to ten questions a week from the lessons you finished in the last four weeks.',
  },
  {
    part: 'Checks in the lessons',
    percent: GRADE_WEIGHTS.checks,
    what: 'The quick questions in each lesson; your first answer counts.',
  },
];

/** The final assessment's rules and the pass mark, from AssessmentPolicy and GradePolicy. */
export const FINAL_RULES = {
  challenges: CHALLENGES_TO_UNLOCK,
  firstChallengeDaysOld: CHALLENGE_SPAN_DAYS,
  maxQuestions: FINAL_MAX_ITEMS,
  retakeHours: RETAKE_HOURS,
  passPercent: PASS_PERCENT,
} as const;
