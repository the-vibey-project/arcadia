// A book's coursework: where each assignment's private file lives, which assignments publish,
// and the checks `arcadia check` runs on a course.yaml beyond its schema. When the book has a
// coursework outline, every quiz it asks for must sit in its week of course.yaml before the book
// is graded or passes `arcadia check`: a quiz that failed QuizPolicy twice is never written, and a
// dropped one takes its unit with it, so course.yaml alone cannot tell a skipped week. The rule
// is for checking and publishing only; drafting fills course.yaml one unit at a time.
import {
  CourseHours,
  FINAL_MIN_ITEMS_FOR_CREDIT,
  HOURS_PER_CREDIT,
  type CourseworkOutline,
} from '@arcadia/domain';
import type { AssignmentKey, Course } from './interfaces/assignment-ports.interface';

/** Where a book's challenge bank (its reviewed checks) lives in the private bucket. */
export const challengeBankKey = (book: string) => `challenge/${book}.json`;

/** Where a book's exam bank (its reviewed exam items) lives in the private bucket. */
export const examBankKey = (book: string) => `exam/${book}.json`;

/** Where an assignment's file lives in the private bucket. */
export const assignmentKeyPath = (assignmentId: string) => `assignments/${assignmentId}.json`;

/** An outlined quiz that is not in its week of course.yaml; `listedUnder` when another week has it. */
export interface SkippedAssignment {
  readonly id: string;
  readonly week: number;
  readonly listedUnder?: number;
}

/** The outline's quizzes that course.yaml's unit for their week does not list, in week order. */
export function skippedAssignments(
  course: Course,
  outline: CourseworkOutline | null,
): SkippedAssignment[] {
  return (outline?.units ?? []).flatMap(({ week, assignment: { id } }): SkippedAssignment[] => {
    const owner = course.units.find((u) => u.assignments.includes(id));
    if (owner?.week === week) return [];
    return [owner ? { id, week, listedUnder: owner.week } : { id, week }];
  });
}

/**
 * A book is a graded course only when its course.yaml defines at least one assignment, every unit
 * sets one, every assignment is reviewed (spec ruling 1) and every quiz its outline asks for sits
 * in its week: drafts alone must not earn an assessment or a grade, and neither must a book whose
 * week lost its quiz (one that failed QuizPolicy twice, or was dropped, along with its unit).
 */
export const isGradedCourse = (course: Course, outline: CourseworkOutline | null): boolean =>
  course.assignments.length > 0 &&
  course.units.every((u) => u.assignments.length > 0) &&
  course.assignments.every((a) => a.reviewed) &&
  skippedAssignments(course, outline).length === 0;

/**
 * The assignments whose private files the build publishes: all of a graded course's, none of
 * any other's, so a reviewed assignment of a half-approved book cannot be opened or submitted
 * by its id.
 */
export const publishedAssignments = (
  course: Course,
  outline: CourseworkOutline | null,
): readonly AssignmentKey[] => (isGradedCourse(course, outline) ? course.assignments : []);

export class CheckCourse {
  /** Problems with a course, one line each; empty when it checks out. */
  run(
    book: string,
    course: Course,
    outline: CourseworkOutline | null,
    lessons: readonly { id: string; minutes: number }[],
    practice: { checks: number; cards: number; exam: number },
  ): string[] {
    const problems: string[] = [];
    const known = new Set(lessons.map((l) => l.id));
    for (const unit of course.units) {
      for (const lesson of unit.lessons) {
        if (!known.has(lesson)) {
          problems.push(
            `${book}: unit ${String(unit.week)} lists ${lesson}, which is not a lesson of this book`,
          );
        }
      }
    }
    // A book with no assignments at all is simply not graded; one with some must set one in
    // every unit, or it would never become a graded course.
    if (course.units.some((u) => u.assignments.length > 0)) {
      for (const unit of course.units.filter((u) => u.assignments.length === 0)) {
        problems.push(
          `${book}: unit ${String(unit.week)} has no assignment, though another unit has one; draft its quiz or the book is not graded`,
        );
      }
    }
    // Likewise a book with quizzes must have every one its outline asks for, each in its week.
    if (course.assignments.length > 0) {
      for (const { id, week, listedUnder } of skippedAssignments(course, outline)) {
        const at = String(week);
        problems.push(
          listedUnder === undefined
            ? `${book}: course.yaml has no week ${at} quiz ${id}, which coursework-outline.yaml asks for; draft it (arcadia coursework ${book}) or the book is not graded`
            : `${book}: ${id} is outlined for week ${at} but course.yaml lists it under week ${String(listedUnder)}; move it to week ${at} or the book is not graded`,
        );
      }
    }
    if (course.credits !== undefined) {
      const hours = new CourseHours().of({
        readingMinutes: lessons.reduce((sum, l) => sum + l.minutes, 0),
        checks: practice.checks,
        cards: practice.cards,
        assignmentHours: course.assignments
          .filter((a) => a.reviewed)
          .reduce((sum, a) => sum + a.hours, 0),
      });
      const needed = course.credits * HOURS_PER_CREDIT;
      if (hours < needed) {
        problems.push(
          `${book}: ${hours.toFixed(1)} hours for ${String(course.credits)} credits, ${(needed - hours).toFixed(1)} short of ${String(needed)}`,
        );
      }
      if (practice.exam < FINAL_MIN_ITEMS_FOR_CREDIT) {
        problems.push(
          `${book}: declares ${String(course.credits)} credits but has ${String(practice.exam)} reviewed exam items; a final assessment needs at least ${String(FINAL_MIN_ITEMS_FOR_CREDIT)}`,
        );
      }
    }
    return problems;
  }
}
