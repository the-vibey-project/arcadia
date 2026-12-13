import { describe, expect, it } from 'vitest';
import { checkAnswerFrom } from '../lib/practice-answer';

describe('checkAnswerFrom', () => {
  it('reads a lesson, a check and a choice', () => {
    expect(checkAnswerFrom({ lessonId: 'b/c/l', index: 2, choice: 0 })).toEqual({
      lessonId: 'b/c/l',
      index: 2,
      choice: 0,
    });
  });

  it('refuses anything else', () => {
    for (const body of [
      undefined,
      null,
      'b/c/l',
      [],
      { lessonId: 'b/c/l', index: 0 },
      { lessonId: 1, index: 0, choice: 0 },
      { lessonId: 'b/c/l', index: -1, choice: 0 },
      { lessonId: 'b/c/l', index: 0.5, choice: 0 },
      { lessonId: 'b/c/l', index: '0', choice: 0 },
      { lessonId: 'b/c/l', index: 0, choice: Number.NaN },
      { lessonId: 'b/c/l', index: 1e20, choice: 0 },
    ]) {
      expect(checkAnswerFrom(body), JSON.stringify(body)).toBeUndefined();
    }
  });
});
