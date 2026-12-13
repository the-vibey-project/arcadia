import { describe, expect, it } from 'vitest';
import { gradeLabel, lessonsDone, levelProgress } from '../lib/progress-view';

describe('levelProgress', () => {
  it('says how far into the level the learner is and how much is left', () => {
    expect(levelProgress(210)).toEqual({ level: 2, into: 110, span: 200, toNext: 90, percent: 55 });
  });

  it('starts at level 1 with nothing earned, and turns over exactly at a level’s floor', () => {
    expect(levelProgress(0)).toEqual({ level: 1, into: 0, span: 100, toNext: 100, percent: 0 });
    expect(levelProgress(300)).toEqual({ level: 3, into: 0, span: 300, toNext: 300, percent: 0 });
  });
});

describe('lessonsDone', () => {
  it('counts the course’s lessons this learner has finished', () => {
    expect(lessonsDone(new Set(['a', 'c']), ['a', 'b'])).toEqual({
      done: 1,
      total: 2,
    });
  });
});

describe('gradeLabel', () => {
  it('shows the letter and percent once nothing is missing', () => {
    expect(gradeLabel({ percent: 70.5, letter: 'C', gaps: [] })).toBe('C · 70.5%');
  });

  it('says there is no grade yet while anything is missing', () => {
    expect(gradeLabel({ percent: 40, letter: 'F', gaps: ['final'] })).toBe('No grade yet');
  });
});
