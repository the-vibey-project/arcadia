export interface CourseHoursInput {
  readonly readingMinutes: number;
  readonly checks: number;
  readonly cards: number;
  readonly assignmentHours: number;
}

export interface CourseHoursInterface {
  of(input: CourseHoursInput): number;
}
