/** The assignment an outlined unit asks for; `arcadia coursework` drafts it as a quiz. */
export interface OutlineAssignment {
  readonly id: string;
  readonly title: string;
  readonly brief: string;
}

export interface OutlineUnit {
  readonly week: number;
  readonly title: string;
  readonly lessons: readonly string[];
  readonly assignment: OutlineAssignment;
}

export interface CourseworkOutline {
  readonly units: readonly OutlineUnit[];
}

/** What the outline is checked against: the book's lessons, in order. */
export interface OutlineFacts {
  readonly book: string;
  readonly lessonIds: readonly string[];
}

export interface OutlinePolicyInterface {
  problems(outline: CourseworkOutline, facts: OutlineFacts): string[];
}
