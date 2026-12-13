/** One multiple-choice question; `answer` is the 0-based index of the one right choice. */
export interface QuizQuestion {
  prompt: string;
  choices: string[];
  answer: number;
  /** A sentence from one of the unit's lessons that the answer rests on. */
  quote: string;
}

/** A drafted quiz assignment: graded instantly, so there is no rubric. */
export interface QuizDraft {
  kind: 'quiz';
  title: string;
  hours: number;
  /** A short case the questions are asked about; optional. */
  scenario?: string;
  questions: QuizQuestion[];
}

export interface QuizPolicyInterface {
  /**
   * Everything wrong with a quiz draft; empty means it may be written. `unitText` is the text of
   * the unit's lessons, `practicePrompts` the prompts of their practice checks, reviewed or not.
   */
  problems(draft: QuizDraft, unitText: string, practicePrompts: readonly string[]): string[];
}
