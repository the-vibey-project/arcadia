/** One session of a book's discussion guide, as read from the manuscript. */
export interface GuideSessionSource {
  /** The session's own title, without "Session One:". */
  readonly title: string;
  /** The reading it covers, as written: "Chapters 29-33 and Epilogue". Empty when absent. */
  readonly chapters: string;
  readonly overview: string;
  readonly questions: readonly string[];
  readonly thisWeek: string;
  readonly goDeeper: string;
}

export interface CourseChapterRef {
  readonly id: string;
  readonly index: number;
}

export interface AgendaStep {
  readonly label: string;
  readonly minutes: number;
}

/** The guide's words for one session; only present while the book's text may be published. */
export interface SessionText {
  readonly overview: string;
  readonly questions: readonly string[];
  readonly thisWeek: string;
  readonly goDeeper: string;
}

export interface GroupSession {
  readonly number: number;
  readonly title: string;
  /** Course chapter IDs to finish before the meeting. */
  readonly prepare: readonly string[];
  readonly questionCount: number;
  readonly agenda: readonly AgendaStep[];
  readonly text?: SessionText;
}

export interface StudyGuideOptions {
  /** Named readings ("Epilogue") and the course chapter index each one means. */
  readonly names?: Readonly<Record<string, number>>;
  /** Length of one meeting. */
  readonly minutes?: number;
}

export interface StudyGuidePlan {
  readonly sessions: readonly GroupSession[];
  /** Reading references that match no course chapter: reported, never guessed. */
  readonly unresolved: readonly string[];
}

export interface StudyGuidePlannerInterface {
  plan(
    sources: readonly GuideSessionSource[],
    chapters: readonly CourseChapterRef[],
    textFull: boolean,
  ): StudyGuidePlan;
}
