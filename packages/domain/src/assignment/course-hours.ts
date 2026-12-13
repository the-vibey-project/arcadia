// The hours a course asks of a learner (Plan 5 ruling 15): reading, 2 minutes per check, 2 per
// card across its reviews, the assignments' own estimates, and 2 hours of final assessment.
import type { CourseHoursInput, CourseHoursInterface } from './interfaces/assignment.interface';

const MINUTES_PER_CHECK = 2;
const MINUTES_PER_CARD = 2;
const FINAL_ASSESSMENT_HOURS = 2;
export const HOURS_PER_CREDIT = 45;

export class CourseHours implements CourseHoursInterface {
  of({ readingMinutes, checks, cards, assignmentHours }: CourseHoursInput): number {
    const minutes = readingMinutes + checks * MINUTES_PER_CHECK + cards * MINUTES_PER_CARD;
    return Math.round((minutes / 60 + assignmentHours + FINAL_ASSESSMENT_HOURS) * 10) / 10;
  }
}
