// Which drafted quizzes may be written or approved. A quiz is graded instantly, so every
// question must have exactly one right choice and rest on a sentence the unit really contains:
// a drafted question cannot test what the lessons never say. Choice and quote rules are the
// ones lesson checks use, and a quiz quote must also be a whole sentence of at least
// MIN_QUOTE_WORDS words: a word or two is found in almost any unit and proves nothing. The
// right choice may be strictly the longest, and likewise strictly the shortest, in at most
// MAX_LENGTH_TELL_SHARE of the questions (about chance with 3 or 4 choices), or a learner scores
// by always picking the longest, or the shortest, choice. A prompt may not copy a practice check
// of the unit's lessons (reviewed or not): free lessons' checks are public, so a copied prompt
// would give a quiz question, and through the check its answer, away. Prompts are compared with
// case and spacing ignored; one that contains the other counts when the shorter has at least
// MIN_COPIED_PROMPT_CHARS characters. The
// message names those questions and what to change, because it goes back to the model in the
// repair turn. Question numbers in messages are 1-based.
import { checkProblems, quoteProblems, squash } from '../practice/practice-policy';
import type { QuizDraft, QuizPolicyInterface, QuizQuestion } from './interfaces/quiz.interface';

export const MIN_QUESTIONS = 6;
export const MAX_QUESTIONS = 12;
export const MIN_QUIZ_HOURS = 0.25;
export const MAX_QUIZ_HOURS = 2;
export const MAX_SCENARIO_WORDS = 250;
export const MIN_QUOTE_WORDS = 6;
export const MAX_LENGTH_TELL_SHARE = 1 / 3;
export const MIN_COPIED_PROMPT_CHARS = 20;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Whether the right choice, trimmed, beats every other choice on `beats`: a tie does not count. */
function rightBeatsAll(
  { choices, answer }: QuizQuestion,
  beats: (right: number, other: number) => boolean,
): boolean {
  const lengths = choices.map((choice) => choice.trim().length);
  const right = lengths[answer];
  return (
    right !== undefined &&
    lengths.length > 1 &&
    lengths.every((l, i) => i === answer || beats(right, l))
  );
}

/** One problem when the right choice is strictly the `extreme` in more than the limit of questions. */
function lengthTellProblems(
  questions: readonly QuizQuestion[],
  extreme: 'longest' | 'shortest',
): string[] {
  const beats =
    extreme === 'longest'
      ? (right: number, other: number) => right > other
      : (right: number, other: number) => right < other;
  const found = questions.flatMap((q, i) => (rightBeatsAll(q, beats) ? [i + 1] : []));
  const limit = Math.floor(questions.length * MAX_LENGTH_TELL_SHARE);
  if (found.length <= limit) return [];
  const fix =
    extreme === 'longest'
      ? 'shorten the right choice or lengthen the wrong ones'
      : 'lengthen the right choice or shorten the wrong ones';
  return [
    `the right choice is the ${extreme} in ${String(found.length)} of ${String(questions.length)} questions (${found.join(', ')}); at most ${String(limit)} may be, so in those questions ${fix}, without changing which choice is right`,
  ];
}

/** A prompt as compared with practice checks: case and spacing do not matter. */
const promptKey = (prompt: string) => squash(prompt).toLowerCase();

/** Whether `prompt` matches one of the practice prompts, or one holds the other, long enough. */
function copiesPractice(prompt: string, practice: readonly string[]): boolean {
  const mine = promptKey(prompt);
  return (
    mine !== '' &&
    practice.some((theirs) => {
      if (theirs === '') return false;
      if (theirs === mine) return true;
      const [shorter, longer] = theirs.length < mine.length ? [theirs, mine] : [mine, theirs];
      return shorter.length >= MIN_COPIED_PROMPT_CHARS && longer.includes(shorter);
    })
  );
}

export class QuizPolicy implements QuizPolicyInterface {
  problems(draft: QuizDraft, unitText: string, practicePrompts: readonly string[]): string[] {
    const found: string[] = [];
    if (!draft.title.trim()) found.push('title is empty');
    if (!(draft.hours >= MIN_QUIZ_HOURS && draft.hours <= MAX_QUIZ_HOURS)) {
      found.push(
        `hours ${String(draft.hours)} is outside ${String(MIN_QUIZ_HOURS)} to ${String(MAX_QUIZ_HOURS)}`,
      );
    }
    if (draft.scenario !== undefined) {
      const scenarioWords = words(draft.scenario);
      if (scenarioWords === 0) found.push('scenario is empty');
      if (scenarioWords > MAX_SCENARIO_WORDS) {
        found.push(
          `scenario has ${String(scenarioWords)} words; the limit is ${String(MAX_SCENARIO_WORDS)}`,
        );
      }
    }
    const count = draft.questions.length;
    if (count < MIN_QUESTIONS || count > MAX_QUESTIONS) {
      found.push(
        `needs ${String(MIN_QUESTIONS)} to ${String(MAX_QUESTIONS)} questions, has ${String(count)}`,
      );
    }
    const unit = squash(unitText);
    const practice = practicePrompts.map(promptKey);
    const seen = new Set<string>();
    draft.questions.forEach((question, i) => {
      const at = `question ${String(i + 1)}`;
      found.push(...checkProblems(question, at), ...quoteProblems(question.quote, unit, at));
      const quoteWords = words(question.quote);
      if (quoteWords > 0 && quoteWords < MIN_QUOTE_WORDS) {
        found.push(
          `${at}: quote has ${String(quoteWords)} ${quoteWords === 1 ? 'word' : 'words'}; a quote needs at least ${String(MIN_QUOTE_WORDS)}`,
        );
      }
      const prompt = question.prompt.trim().toLowerCase();
      if (prompt && seen.has(prompt)) found.push(`${at}: prompt repeats an earlier question`);
      seen.add(prompt);
      if (copiesPractice(question.prompt, practice)) {
        found.push(
          `${at}: its prompt copies a practice question of the unit's lessons; write a new question rather than reuse the lesson's practice question`,
        );
      }
    });
    if (count >= 2 && new Set(draft.questions.map((q) => q.answer)).size === 1) {
      found.push('every question has its answer at the same position');
    }
    found.push(
      ...lengthTellProblems(draft.questions, 'longest'),
      ...lengthTellProblems(draft.questions, 'shortest'),
    );
    return found;
  }
}
