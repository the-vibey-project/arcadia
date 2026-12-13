// One in-lesson check's state in the practice panel. Choosing a radio only selects: in a
// radio group the arrow keys move the selection, so a keyboard or screen-reader learner would
// otherwise record their graded first attempt on whichever option they passed. Only "Check"
// sends the answer, and the first one sent locks the question.

export interface Verdict {
  readonly correct: boolean;
  readonly answer: number;
  readonly explain: string;
}

export interface CheckState {
  /** The radio the learner has selected, not yet sent. */
  readonly selected?: number;
  /** The choice sent for grading: the question is locked from then on. */
  readonly chosen?: number;
  readonly pending?: boolean;
  readonly verdict?: Verdict;
  readonly error?: string;
}

const locked = (state: CheckState) => state.chosen !== undefined;

/** Moves the selection; a locked question keeps its state. */
export const select = (state: CheckState, choice: number): CheckState =>
  locked(state) ? state : { selected: choice };

/** Locks the selected choice and says which one to send; nothing when there is none. */
export function submit(state: CheckState): { state: CheckState; choice?: number } {
  if (locked(state) || state.selected === undefined) return { state };
  const choice = state.selected;
  return { state: { selected: choice, chosen: choice, pending: true }, choice };
}
