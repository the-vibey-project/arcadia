/** A lesson as the planner sees it: its length in the manuscript and its audio rights. */
export interface ClipLesson {
  readonly id: string;
  /** Words in the manuscript, before any excerpt cut: they set where the lesson is read. */
  readonly words: number;
  /** What the rights allow: `'full'`, or at most this many seconds (`0` for none). */
  readonly audioSeconds: number | 'full';
}

/** The stretch of the chapter's recording a lesson plays. */
export interface LessonClip {
  readonly lessonId: string;
  readonly start: number;
  readonly seconds: number;
}

export interface LessonClipPlannerInterface {
  plan(durationSeconds: number, lessons: readonly ClipLesson[]): LessonClip[];
}
