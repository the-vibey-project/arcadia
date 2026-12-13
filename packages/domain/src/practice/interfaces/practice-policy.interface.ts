/** One multiple-choice question, answered by choosing a single option. */
export interface QuickCheck {
  readonly prompt: string;
  readonly choices: readonly string[];
  /** 0-based index into `choices`. */
  readonly answer: number;
  /** Shown after any attempt: why the answer is right. */
  readonly explain: string;
}

/** A spaced-review card. `quote` is the lesson sentence it rests on; it is never published. */
export interface Flashcard {
  readonly front: string;
  readonly back: string;
  readonly quote: string;
}

/** A held-out question for the final assessment, never shown in the lesson itself. */
export interface ExamItem extends QuickCheck {
  /** The lesson text the answer rests on; never published. */
  readonly quote: string;
}

/** A lesson's practice: a summary in the course's own words, and checks answerable from it. */
export interface LessonPractice {
  readonly lessonId: string;
  /** Only reviewed practice is published; drafts show only in local previews. */
  readonly reviewed: boolean;
  readonly summary: string;
  readonly checks: readonly QuickCheck[];
  /** Empty for a `arcadia.practice/v1` file. */
  readonly cards: readonly Flashcard[];
  /** Empty for a `arcadia.practice/v1` file. */
  readonly exam: readonly ExamItem[];
}

export interface PracticePolicyInterface {
  /**
   * Every reason this practice cannot ship; empty when it is sound. `lessonText` is the
   * lesson's own text, which every card's and exam item's quote must come from.
   */
  problems(practice: LessonPractice, lessonText: string): string[];
}
