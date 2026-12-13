// The help page (/help) explains streaks, XP, the daily review, quizzes, grades and certificates
// with the numbers the site enforces, read from the domain, and the pages where each feature
// appears link to its section.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELP } from '../lib/help';

const source = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('the help page’s facts', () => {
  it('states XP and levels as XpRules and LevelCurve count them', () => {
    expect(HELP.xp).toEqual({
      lesson: 10,
      check: 5,
      reviewCard: 1,
      quiz: 50,
      challenge: 30,
      finalAssessment: 100,
    });
    expect(HELP.levels).toEqual([
      { level: 2, xp: 100 },
      { level: 3, xp: 300 },
      { level: 4, xp: 600 },
      { level: 5, xp: 1000 },
    ]);
  });

  it('states the streak freezes, the review and the assessments as the site enforces them', () => {
    expect(HELP.freezes).toEqual({ start: 1, perDays: 7, max: 2 });
    expect(HELP.review).toEqual({ due: 20, fresh: 5 });
    expect(HELP.challenge).toEqual({ questions: 10, windowDays: 28 });
    expect(HELP.retakeHours).toBe(24);
    expect(HELP.passPercent).toBe(70);
  });
});

describe('links to help', () => {
  it('links each feature’s page to its section', () => {
    expect(source('components/progress-panel.tsx')).toContain('href="/help#streaks"');
    expect(source('app/review/page.tsx')).toContain('href="/help#review"');
    expect(source('app/challenge/page.tsx')).toContain('href="/help#quizzes"');
    expect(source('app/courses/[book]/syllabus/page.tsx')).toContain('href="/help#grades"');
  });
});
