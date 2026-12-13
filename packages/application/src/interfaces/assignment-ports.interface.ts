import type { QuizQuestion } from '@arcadia/domain';

/**
 * A multiple-choice quiz, graded instantly. The private file holds the questions, answers and
 * quotes; a learner's browser gets the questions later, through a signed set, never from here.
 */
export interface QuizAssignment {
  /** `<book>/<slug>`. */
  readonly id: string;
  readonly book: string;
  /** Only reviewed quizzes are published. */
  readonly reviewed: boolean;
  readonly title: string;
  readonly hours: number;
  readonly kind: 'quiz';
  readonly scenario?: string | undefined;
  readonly questions: readonly QuizQuestion[];
}

/** An assignment as the private bucket holds it (`assignments/<id>.json`): always a quiz. */
export type AssignmentKey = QuizAssignment;

export interface CourseUnit {
  readonly week: number;
  readonly title: string;
  readonly lessons: readonly string[];
  readonly assignments: readonly string[];
}

/** A book's coursework beyond its lessons (`content/sources/<book>/course.yaml`). */
export interface Course {
  /** Declared credit hours; the hours check applies only when set. */
  readonly credits?: number;
  readonly units: readonly CourseUnit[];
  readonly assignments: readonly AssignmentKey[];
}

export interface AssignmentKeysInterface {
  open(assignmentId: string): Promise<AssignmentKey | null>;
}
