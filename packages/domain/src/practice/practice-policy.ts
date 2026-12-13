// Rules for a lesson's practice, checked before anything is published. Retrieval practice
// works only when the question is answerable and the feedback is right, so a malformed
// check (an answer outside its choices, two identical choices) is an error, not a warning.
// The summary is capped so it stays a summary: while a book's text is excerpt-only, the
// summary must not become a back door around the 10% rule. Every card and exam item quotes
// the lesson sentence it rests on, so a drafted card cannot teach what the book never says.
import type {
  LessonPractice,
  PracticePolicyInterface,
  QuickCheck,
} from './interfaces/practice-policy.interface';

export const MAX_SUMMARY_WORDS = 120;
export const MAX_CHECKS = 5;
export const CHOICES = { min: 2, max: 5 } as const;
export const MAX_CARDS = 6;
export const MAX_EXAM_ITEMS = 2;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Line wraps and indentation move when a manuscript is reflowed; the words do not. */
export const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** `explain` is optional so a question without feedback (a quiz) shares these rules. */
export function checkProblems(
  check: Omit<QuickCheck, 'explain'> & { explain?: string },
  at: string,
): string[] {
  const found: string[] = [];
  if (!check.prompt.trim()) found.push(`${at}: prompt is empty`);
  if (check.explain !== undefined && !check.explain.trim())
    found.push(`${at}: explanation is empty`);
  if (check.choices.length < CHOICES.min || check.choices.length > CHOICES.max) {
    found.push(`${at}: needs ${String(CHOICES.min)} to ${String(CHOICES.max)} choices`);
  }
  const normalized = check.choices.map((c) => c.trim().toLowerCase());
  if (normalized.some((c) => !c)) found.push(`${at}: a choice is empty`);
  if (new Set(normalized).size !== normalized.length) found.push(`${at}: two choices are the same`);
  if (!Number.isInteger(check.answer) || check.answer < 0 || check.answer >= check.choices.length) {
    found.push(`${at}: answer ${String(check.answer)} is not one of its choices`);
  }
  return found;
}

export function quoteProblems(quote: string, lesson: string, at: string): string[] {
  const wanted = squash(quote);
  if (!wanted) return [`${at}: quote is empty`];
  return lesson.includes(wanted) ? [] : [`${at}: quote is not in the lesson`];
}

export class PracticePolicy implements PracticePolicyInterface {
  problems(practice: LessonPractice, lessonText: string): string[] {
    const found: string[] = [];
    const summaryWords = words(practice.summary);
    if (summaryWords === 0) found.push('summary is empty');
    if (summaryWords > MAX_SUMMARY_WORDS) {
      found.push(
        `summary has ${String(summaryWords)} words; the limit is ${String(MAX_SUMMARY_WORDS)}`,
      );
    }
    if (practice.checks.length === 0 || practice.checks.length > MAX_CHECKS) {
      found.push(`needs 1 to ${String(MAX_CHECKS)} checks, has ${String(practice.checks.length)}`);
    }
    if (practice.cards.length > MAX_CARDS) {
      found.push(`needs at most ${String(MAX_CARDS)} cards, has ${String(practice.cards.length)}`);
    }
    if (practice.exam.length > MAX_EXAM_ITEMS) {
      found.push(
        `needs at most ${String(MAX_EXAM_ITEMS)} exam items, has ${String(practice.exam.length)}`,
      );
    }
    const lesson = squash(lessonText);
    practice.checks.forEach((check, i) =>
      found.push(...checkProblems(check, `check ${String(i + 1)}`)),
    );
    practice.cards.forEach((card, i) => {
      const at = `card ${String(i + 1)}`;
      if (!card.front.trim()) found.push(`${at}: front is empty`);
      if (!card.back.trim()) found.push(`${at}: back is empty`);
      found.push(...quoteProblems(card.quote, lesson, at));
    });
    practice.exam.forEach((item, i) => {
      const at = `exam ${String(i + 1)}`;
      found.push(...checkProblems(item, at), ...quoteProblems(item.quote, lesson, at));
    });
    return found;
  }
}
