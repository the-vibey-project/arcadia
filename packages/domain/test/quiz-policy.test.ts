import { describe, expect, it } from 'vitest';
import {
  MAX_LENGTH_TELL_SHARE,
  MAX_QUESTIONS,
  MAX_SCENARIO_WORDS,
  MIN_COPIED_PROMPT_CHARS,
  MIN_QUOTE_WORDS,
  QuizPolicy,
} from '../src/coursework/quiz-policy';
import type { QuizDraft, QuizQuestion } from '../src/coursework/interfaces/quiz.interface';

const UNIT =
  'Grace is a gift from God.\nIt is not earned, and it is never\n  owed. Mercy withholds a penalty.';
const question = (n: number, over: Partial<QuizQuestion> = {}): QuizQuestion => ({
  prompt: `Question ${String(n)}?`,
  choices: ['A', 'B', 'C'],
  answer: n % 3,
  quote: 'Grace is a gift from God.',
  ...over,
});
const questions = (count: number) => Array.from({ length: count }, (_, i) => question(i + 1));
const draft = (over: Partial<QuizDraft> = {}): QuizDraft => ({
  kind: 'quiz',
  title: 'Grace and mercy',
  hours: 0.5,
  questions: questions(6),
  ...over,
});
const policy = new QuizPolicy();
const withQuestion = (i: number, over: Partial<QuizQuestion>): QuizDraft => {
  const list = questions(6).map((q, at) => (at === i ? { ...q, ...over } : q));
  return draft({ questions: list });
};

describe('QuizPolicy', () => {
  it('accepts a sound quiz, with or without a scenario', () => {
    expect(policy.problems(draft(), UNIT, [])).toEqual([]);
    expect(policy.problems(draft({ scenario: 'A short case.', hours: 2 }), UNIT, [])).toEqual([]);
    expect(
      policy.problems(draft({ questions: questions(MAX_QUESTIONS), hours: 0.25 }), UNIT, []),
    ).toEqual([]);
  });

  it('matches a quote across line wraps', () => {
    const wrapped = withQuestion(1, { quote: 'It is not earned, and it is never owed.' });
    expect(policy.problems(wrapped, UNIT, [])).toEqual([]);
  });

  it('needs 6 to 12 questions', () => {
    expect(policy.problems(draft({ questions: questions(5) }), UNIT, [])).toEqual([
      'needs 6 to 12 questions, has 5',
    ]);
    expect(policy.problems(draft({ questions: questions(13) }), UNIT, [])).toEqual([
      'needs 6 to 12 questions, has 13',
    ]);
  });

  it('keeps hours between 0.25 and 2', () => {
    expect(policy.problems(draft({ hours: 3 }), UNIT, [])).toEqual([
      'hours 3 is outside 0.25 to 2',
    ]);
    expect(policy.problems(draft({ hours: 0.1 }), UNIT, [])).toEqual([
      'hours 0.1 is outside 0.25 to 2',
    ]);
    expect(policy.problems(draft({ hours: Number.NaN }), UNIT, [])).toEqual([
      'hours NaN is outside 0.25 to 2',
    ]);
  });

  it('needs a title', () => {
    expect(policy.problems(draft({ title: '  ' }), UNIT, [])).toEqual(['title is empty']);
  });

  it('caps the scenario at 250 words and rejects an empty one', () => {
    const long = Array.from({ length: MAX_SCENARIO_WORDS + 1 }, () => 'word').join(' ');
    expect(policy.problems(draft({ scenario: long }), UNIT, [])).toEqual([
      'scenario has 251 words; the limit is 250',
    ]);
    const exact = Array.from({ length: MAX_SCENARIO_WORDS }, () => 'word').join(' ');
    expect(policy.problems(draft({ scenario: exact }), UNIT, [])).toEqual([]);
    expect(policy.problems(draft({ scenario: ' ' }), UNIT, [])).toEqual(['scenario is empty']);
  });

  it('names the question for a quote the unit does not contain', () => {
    expect(
      policy.problems(
        withQuestion(2, { quote: 'This sentence is nowhere in the unit.' }),
        UNIT,
        [],
      ),
    ).toEqual(['question 3: quote is not in the lesson']);
    expect(policy.problems(withQuestion(0, { quote: '  ' }), UNIT, [])).toEqual([
      'question 1: quote is empty',
    ]);
  });

  it('needs each quote to be a sentence of at least 6 words, not a phrase', () => {
    expect(MIN_QUOTE_WORDS).toBe(6);
    expect(
      policy.problems(withQuestion(1, { quote: 'Mercy withholds a penalty.' }), UNIT, []),
    ).toEqual(['question 2: quote has 4 words; a quote needs at least 6']);
    expect(policy.problems(withQuestion(2, { quote: 'gift' }), UNIT, [])).toEqual([
      'question 3: quote has 1 word; a quote needs at least 6',
    ]);
    // Exactly 6 words passes; a short quote not in the unit reports both.
    expect(
      policy.problems(withQuestion(3, { quote: 'Grace is a gift from God.' }), UNIT, []),
    ).toEqual([]);
    expect(policy.problems(withQuestion(0, { quote: 'Not here.' }), UNIT, [])).toEqual([
      'question 1: quote is not in the lesson',
      'question 1: quote has 2 words; a quote needs at least 6',
    ]);
  });

  it('names the question for choice problems', () => {
    expect(policy.problems(withQuestion(3, { choices: ['A'], answer: 0 }), UNIT, [])).toEqual([
      'question 4: needs 2 to 5 choices',
    ]);
    expect(
      policy.problems(withQuestion(3, { choices: ['A', 'a', 'C'], answer: 0 }), UNIT, []),
    ).toEqual(['question 4: two choices are the same']);
    expect(policy.problems(withQuestion(4, { answer: 3 }), UNIT, [])).toEqual([
      'question 5: answer 3 is not one of its choices',
    ]);
    expect(policy.problems(withQuestion(0, { prompt: ' ' }), UNIT, [])).toContain(
      'question 1: prompt is empty',
    );
  });

  it('rejects repeated prompts', () => {
    const repeated = withQuestion(4, { prompt: ' question 2? ' });
    expect(policy.problems(repeated, UNIT, [])).toEqual([
      'question 5: prompt repeats an earlier question',
    ]);
  });

  it('rejects a quiz whose answers all sit at the same index', () => {
    const same = draft({ questions: questions(6).map((q) => ({ ...q, answer: 0 })) });
    expect(policy.problems(same, UNIT, [])).toEqual([
      'every question has its answer at the same position',
    ]);
  });

  describe('the right choice may not give itself away by length', () => {
    /**
     * `count` questions with four choices. The right choice is the longest in those numbered
     * (1-based) in `longest` and the shortest in those in `shortest`; elsewhere it falls between.
     * A wrong choice matches the right one's length in those in `tie`, so it is a tie, not a win.
     */
    const lengthQuiz = (
      count: number,
      longest: number[],
      tie: number[] = [],
      shortest: number[] = [],
    ) =>
      draft({
        questions: questions(count).map((q, i) => {
          const n = i + 1;
          const wrong = ['Wrong one', 'Wrong choice two', 'Wrong six'];
          const right = longest.includes(n)
            ? 'A longer right choice'
            : shortest.includes(n)
              ? 'Right'
              : 'Right answer';
          if (tie.includes(n)) wrong[0] = longest.includes(n) ? 'A longer wrong choice' : 'Wrong';
          const choices = [...wrong];
          choices.splice(q.answer, 0, right);
          return { ...q, choices };
        }),
      });

    it('allows the right choice to be the longest in at most a third of the questions', () => {
      expect(MAX_LENGTH_TELL_SHARE).toBe(1 / 3);
      expect(policy.problems(lengthQuiz(12, [1, 5, 9, 12]), UNIT, [])).toEqual([]);
      expect(policy.problems(lengthQuiz(6, [2, 3]), UNIT, [])).toEqual([]);
      // 7 questions: a third is 2.33, so at most 2.
      expect(policy.problems(lengthQuiz(7, [1, 2]), UNIT, [])).toEqual([]);
    });

    it('reports one over the limit, naming the count, the limit and the questions', () => {
      expect(policy.problems(lengthQuiz(12, [3, 4, 6, 8, 9]), UNIT, [])).toEqual([
        'the right choice is the longest in 5 of 12 questions (3, 4, 6, 8, 9); at most 4 may be, so in those questions shorten the right choice or lengthen the wrong ones, without changing which choice is right',
      ]);
      expect(policy.problems(lengthQuiz(7, [1, 2, 7]), UNIT, [])).toEqual([
        'the right choice is the longest in 3 of 7 questions (1, 2, 7); at most 2 may be, so in those questions shorten the right choice or lengthen the wrong ones, without changing which choice is right',
      ]);
    });

    it('does not count a right choice tied for the longest, and measures trimmed text', () => {
      expect(policy.problems(lengthQuiz(6, [1, 2, 3, 4], [1, 2]), UNIT, [])).toEqual([]);
      expect(policy.problems(lengthQuiz(6, [], [1, 2], [1, 2, 3, 4]), UNIT, [])).toEqual([]);
      const padded = draft({
        questions: questions(6).map((q) => {
          const choices = ['Wrong one', 'Wrong two', 'Wrong six'];
          choices[q.answer] = '   Right one   ';
          return { ...q, choices };
        }),
      });
      expect(policy.problems(padded, UNIT, [])).toEqual([]);
    });

    it('allows the right choice to be the shortest in at most a third of the questions', () => {
      expect(policy.problems(lengthQuiz(12, [], [], [1, 5, 9, 12]), UNIT, [])).toEqual([]);
      expect(policy.problems(lengthQuiz(6, [], [], [2, 3]), UNIT, [])).toEqual([]);
      expect(policy.problems(lengthQuiz(7, [], [], [1, 2]), UNIT, [])).toEqual([]);
    });

    it('reports a right choice that is too often the shortest, with how to repair it', () => {
      expect(policy.problems(lengthQuiz(12, [], [], [3, 4, 6, 8, 9]), UNIT, [])).toEqual([
        'the right choice is the shortest in 5 of 12 questions (3, 4, 6, 8, 9); at most 4 may be, so in those questions lengthen the right choice or shorten the wrong ones, without changing which choice is right',
      ]);
      expect(policy.problems(lengthQuiz(7, [], [], [1, 2, 7]), UNIT, [])).toEqual([
        'the right choice is the shortest in 3 of 7 questions (1, 2, 7); at most 2 may be, so in those questions lengthen the right choice or shorten the wrong ones, without changing which choice is right',
      ]);
    });

    it('reports the longest and the shortest tells as two separate problems', () => {
      expect(policy.problems(lengthQuiz(6, [1, 2, 3], [], [4, 5, 6]), UNIT, [])).toEqual([
        'the right choice is the longest in 3 of 6 questions (1, 2, 3); at most 2 may be, so in those questions shorten the right choice or lengthen the wrong ones, without changing which choice is right',
        'the right choice is the shortest in 3 of 6 questions (4, 5, 6); at most 2 may be, so in those questions lengthen the right choice or shorten the wrong ones, without changing which choice is right',
      ]);
    });

    it('does not count a question whose answer is not one of its choices', () => {
      const quiz = lengthQuiz(6, [1, 2, 4]);
      const broken = {
        ...quiz,
        questions: quiz.questions.map((q, i) => (i === 3 ? { ...q, answer: 7 } : q)),
      };
      expect(policy.problems(broken, UNIT, [])).toEqual([
        'question 4: answer 7 is not one of its choices',
      ]);
    });
  });

  describe("a lesson's practice question", () => {
    const COPIED =
      "question 2: its prompt copies a practice question of the unit's lessons; write a new question rather than reuse the lesson's practice question";
    const PRACTICE = ['Why is grace never owed to anyone?', 'What does mercy withhold?'];

    it('refuses a prompt that matches a practice check, whatever its case and spacing', () => {
      const same = withQuestion(1, { prompt: '  why is GRACE never\n owed to   anyone? ' });
      expect(policy.problems(same, UNIT, PRACTICE)).toEqual([COPIED]);
      const short = withQuestion(1, { prompt: 'What does MERCY withhold?' });
      expect(policy.problems(short, UNIT, PRACTICE)).toEqual([COPIED]);
    });

    it('refuses a prompt that contains a practice check, or is contained in one, of 20 characters or more', () => {
      const longer = withQuestion(1, {
        prompt: 'In the case above, why is grace never owed to anyone?',
      });
      expect(policy.problems(longer, UNIT, PRACTICE)).toEqual([COPIED]);
      const inside = withQuestion(1, { prompt: 'why is grace never owed' });
      expect(policy.problems(inside, UNIT, PRACTICE)).toEqual([COPIED]);
      // The shorter text is exactly the limit long: still a copy.
      const atLimit = 'x'.repeat(MIN_COPIED_PROMPT_CHARS);
      expect(policy.problems(withQuestion(1, { prompt: atLimit }), UNIT, [`${atLimit}?`])).toEqual([
        COPIED,
      ]);
    });

    it('lets a short prompt share words with a practice check, and a new prompt pass', () => {
      const tooShort = 'x'.repeat(MIN_COPIED_PROMPT_CHARS - 1);
      expect(
        policy.problems(withQuestion(1, { prompt: tooShort }), UNIT, [`${tooShort}?`]),
      ).toEqual([]);
      expect(
        policy.problems(withQuestion(1, { prompt: 'mercy withhold?' }), UNIT, PRACTICE),
      ).toEqual([]);
      expect(policy.problems(draft(), UNIT, PRACTICE)).toEqual([]);
    });

    it('ignores an empty practice prompt, and leaves an empty quiz prompt to its own rule', () => {
      expect(policy.problems(draft(), UNIT, ['', '   '])).toEqual([]);
      expect(policy.problems(withQuestion(1, { prompt: ' ' }), UNIT, ['', ...PRACTICE])).toEqual([
        'question 2: prompt is empty',
      ]);
    });
  });

  it('does not report one answer position when there are too few questions to compare', () => {
    expect(policy.problems(draft({ questions: [question(1)] }), UNIT, [])).toEqual([
      'needs 6 to 12 questions, has 1',
    ]);
    expect(policy.problems(draft({ questions: [] }), UNIT, [])).toEqual([
      'needs 6 to 12 questions, has 0',
    ]);
  });
});
