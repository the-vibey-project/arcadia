// The syllabus is found from the course page, and the pricing page says what Pro's grading gives.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('the syllabus links and the pricing copy', () => {
  it('links the syllabus from a graded course’s page', () => {
    expect(source('app/courses/[book]/page.tsx')).toContain(
      'href={`/courses/${book.slug}/syllabus`}',
    );
  });

  it('says what the course hours count, as CourseHours sums them', () => {
    expect(source('app/courses/[book]/syllabus/page.tsx')).toContain(
      'The hours count the reading, the checks in each lesson, reviewing their flashcards, the quizzes and the final assessment.',
    );
  });

  it('says on the pricing page what a graded course gives', () => {
    expect(source('app/pricing/page.tsx')).toContain(
      'Every graded course has a syllabus with real hours, a quiz each week, a final assessment and a course grade, and ends in a certificate anyone can check.',
    );
  });
});
