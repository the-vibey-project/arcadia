import { describe, expect, it } from 'vitest';
import { CourseHours, XpRules } from '../src';

describe('CourseHours', () => {
  it('sums reading, practice, review, assignments and the final assessment', () => {
    expect(
      new CourseHours().of({ readingMinutes: 6000, checks: 300, cards: 400, assignmentHours: 20 }),
    ).toBe(145.3);
  });
});

describe('XpRules for assignments', () => {
  it('awards 50 for an assignment', () => {
    expect(new XpRules().award('assignment')).toBe(50);
  });
});
