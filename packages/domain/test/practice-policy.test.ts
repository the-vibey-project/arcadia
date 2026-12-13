import { describe, expect, it } from 'vitest';
import {
  checkProblems,
  PracticePolicy,
  quoteProblems,
  squash,
} from '../src/practice/practice-policy';
import type {
  ExamItem,
  Flashcard,
  LessonPractice,
  QuickCheck,
} from '../src/practice/interfaces/practice-policy.interface';

const LESSON = 'Grace is a gift.\nIt is not earned, and it is never\n  owed.';
const check: QuickCheck = { prompt: 'Q?', choices: ['A', 'B'], answer: 1, explain: 'Because B.' };
const card: Flashcard = { front: 'Grace is…', back: 'a gift', quote: 'Grace is a gift.' };
const exam: ExamItem = { ...check, quote: 'It is not earned' };
const practice = (over: Partial<LessonPractice> = {}): LessonPractice => ({
  lessonId: 'b/c/l',
  reviewed: false,
  summary: 'A short summary.',
  checks: [check],
  cards: [],
  exam: [],
  ...over,
});
const policy = new PracticePolicy();

describe('PracticePolicy', () => {
  it('accepts sound practice', () => {
    expect(policy.problems(practice(), LESSON)).toEqual([]);
  });

  it('keeps the summary a summary', () => {
    expect(policy.problems(practice({ summary: '  ' }), LESSON)).toEqual(['summary is empty']);
    expect(policy.problems(practice({ summary: Array(121).fill('w').join(' ') }), LESSON)).toEqual([
      'summary has 121 words; the limit is 120',
    ]);
  });

  it('needs between one and five checks', () => {
    expect(policy.problems(practice({ checks: [] }), LESSON)).toEqual([
      'needs 1 to 5 checks, has 0',
    ]);
    expect(policy.problems(practice({ checks: Array(6).fill(check) }), LESSON)).toEqual([
      'needs 1 to 5 checks, has 6',
    ]);
  });

  it('reports every broken part of a check', () => {
    const broken: QuickCheck = {
      prompt: ' ',
      choices: ['Same', 'same ', ''],
      answer: 3,
      explain: '',
    };
    expect(policy.problems(practice({ checks: [broken] }), LESSON)).toEqual([
      'check 1: prompt is empty',
      'check 1: explanation is empty',
      'check 1: a choice is empty',
      'check 1: two choices are the same',
      'check 1: answer 3 is not one of its choices',
    ]);
    const lonely: QuickCheck = { ...check, choices: ['Only'], answer: 0.5 };
    expect(policy.problems(practice({ checks: [lonely] }), LESSON)).toEqual([
      'check 1: needs 2 to 5 choices',
      'check 1: answer 0.5 is not one of its choices',
    ]);
    expect(policy.problems(practice({ checks: [{ ...check, answer: -1 }] }), LESSON)).toEqual([
      'check 1: answer -1 is not one of its choices',
    ]);
  });

  it('accepts a v1 practice with no cards', () => {
    expect(policy.problems(practice({ cards: [], exam: [] }), LESSON)).toEqual([]);
  });

  it('accepts cards and exam items whose quotes are in the lesson', () => {
    expect(policy.problems(practice({ cards: [card], exam: [exam] }), LESSON)).toEqual([]);
  });

  it('rejects more than 6 cards', () => {
    expect(policy.problems(practice({ cards: Array(7).fill(card) }), LESSON)).toEqual([
      'needs at most 6 cards, has 7',
    ]);
  });

  it('rejects more than 2 exam items', () => {
    expect(policy.problems(practice({ exam: Array(3).fill(exam) }), LESSON)).toEqual([
      'needs at most 2 exam items, has 3',
    ]);
  });

  it('rejects a card whose quote is not in the lesson', () => {
    const invented = { ...card, quote: 'Grace is earned.' };
    expect(policy.problems(practice({ cards: [invented] }), LESSON)).toEqual([
      'card 1: quote is not in the lesson',
    ]);
  });

  it('accepts a quote that differs only in whitespace', () => {
    const rewrapped = { ...card, quote: '  it is never owed. ' };
    expect(policy.problems(practice({ cards: [rewrapped] }), LESSON)).toEqual([]);
  });

  it('rejects an empty quote', () => {
    expect(policy.problems(practice({ cards: [{ ...card, quote: ' \n' }] }), LESSON)).toEqual([
      'card 1: quote is empty',
    ]);
    expect(policy.problems(practice({ exam: [{ ...exam, quote: '' }] }), LESSON)).toEqual([
      'exam 1: quote is empty',
    ]);
  });

  it('rejects a card with an empty side', () => {
    expect(
      policy.problems(practice({ cards: [{ ...card, front: '', back: ' ' }] }), LESSON),
    ).toEqual(['card 1: front is empty', 'card 1: back is empty']);
  });

  it('checks exam items like checks', () => {
    const wrong: ExamItem = { ...exam, choices: ['A', 'B', 'C', 'D'], answer: 4 };
    expect(policy.problems(practice({ exam: [wrong] }), LESSON)).toEqual([
      'exam 1: answer 4 is not one of its choices',
    ]);
    const unquoted: ExamItem = { ...exam, quote: 'Works earn it.' };
    expect(policy.problems(practice({ exam: [unquoted] }), LESSON)).toEqual([
      'exam 1: quote is not in the lesson',
    ]);
  });
});

describe('shared check rules', () => {
  it('lets a question without an explanation share the choice rules', () => {
    expect(checkProblems({ prompt: 'Q?', choices: ['A', 'B'], answer: 0 }, 'question 1')).toEqual(
      [],
    );
    expect(checkProblems({ prompt: 'Q?', choices: ['A', 'B'], answer: 5 }, 'question 1')).toEqual([
      'question 1: answer 5 is not one of its choices',
    ]);
    expect(checkProblems({ ...check, explain: ' ' }, 'check 1')).toEqual([
      'check 1: explanation is empty',
    ]);
  });

  it('checks a quote against already squashed text', () => {
    expect(quoteProblems('a  prize', squash(LESSON), 'x')).toEqual([
      'x: quote is not in the lesson',
    ]);
    expect(quoteProblems('is a gift.', squash(LESSON), 'x')).toEqual([]);
  });
});
