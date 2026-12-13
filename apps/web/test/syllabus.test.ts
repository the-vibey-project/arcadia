// The syllabus page's content, from the catalog and the domain's own rules (grade weights, the
// pass mark, the final assessment's unlock): the page states the rules the site enforces.
import { describe, expect, it } from 'vitest';
import type { SiteBook } from '../lib/catalog-types';
import { GRADING, FINAL_RULES, readingTime, syllabusWeeks } from '../lib/syllabus';

const book = {
  slug: 'own',
  title: 'Own Book',
  assignments: [
    { id: 'own/quiz-one', slug: 'quiz-one', title: 'Quiz One', hours: 1.5, week: 1 },
    { id: 'own/quiz-two', slug: 'quiz-two', title: 'Quiz Two', hours: 0.75, week: 2 },
  ],
  syllabus: {
    units: [
      { week: 1, title: 'Beginnings', lessons: 8, minutes: 95, quizzes: ['own/quiz-one'] },
      { week: 2, title: 'Endings', lessons: 3, minutes: 40, quizzes: ['own/quiz-two'] },
    ],
  },
} as unknown as SiteBook;

describe('syllabusWeeks', () => {
  it('gives each week its reading and its quizzes, linked', () => {
    expect(syllabusWeeks(book)).toEqual([
      {
        week: 1,
        title: 'Beginnings',
        lessons: 8,
        reading: 'about 1.5 hours',
        quizzes: [{ title: 'Quiz One', hours: 1.5, href: '/courses/own/assignments/quiz-one' }],
      },
      {
        week: 2,
        title: 'Endings',
        lessons: 3,
        reading: '40 minutes',
        quizzes: [{ title: 'Quiz Two', hours: 0.75, href: '/courses/own/assignments/quiz-two' }],
      },
    ]);
  });

  it('has no weeks for a course without a syllabus', () => {
    expect(syllabusWeeks({ ...book, syllabus: undefined })).toEqual([]);
  });
});

describe('readingTime', () => {
  it('counts minutes under an hour, and half hours above', () => {
    expect(readingTime(1)).toBe('1 minute');
    expect(readingTime(59)).toBe('59 minutes');
    expect(readingTime(60)).toBe('about 1 hour');
    expect(readingTime(100)).toBe('about 1.5 hours');
    expect(readingTime(130)).toBe('about 2 hours');
  });
});

describe('the rules the page states', () => {
  it('weighs the grade as GradePolicy does, adding to 100', () => {
    expect(GRADING.map((g) => [g.part, g.percent])).toEqual([
      ['Quizzes', 45],
      ['Final assessment', 30],
      ['Weekly challenges', 15],
      ['Checks in the lessons', 10],
    ]);
    expect(GRADING.reduce((n, g) => n + g.percent, 0)).toBe(100);
  });

  it('states the final assessment rules from the domain', () => {
    expect(FINAL_RULES).toEqual({
      challenges: 3,
      firstChallengeDaysOld: 14,
      maxQuestions: 40,
      retakeHours: 24,
      passPercent: 70,
    });
  });
});
