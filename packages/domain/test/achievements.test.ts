import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, AchievementRules, type AchievementFacts } from '../src';

const none: AchievementFacts = {
  lessonsDone: 0,
  chaptersDone: 0,
  booksDone: 0,
  assignments: 0,
  challenges: 0,
  bestStreak: 0,
  reviews: 0,
  certificates: 0,
};
const rules = new AchievementRules();

describe('AchievementRules', () => {
  it('earns nothing from nothing', () => {
    expect(rules.earned(none)).toEqual([]);
  });

  const thresholds: [keyof AchievementFacts, number, string][] = [
    ['lessonsDone', 1, 'first-lesson'],
    ['chaptersDone', 1, 'first-chapter'],
    ['booksDone', 1, 'first-book'],
    ['lessonsDone', 50, 'lessons-50'],
    ['assignments', 1, 'first-assignment'],
    ['challenges', 1, 'first-challenge'],
    ['bestStreak', 7, 'streak-7'],
    ['bestStreak', 30, 'streak-30'],
    ['bestStreak', 100, 'streak-100'],
    ['reviews', 100, 'reviews-100'],
    ['reviews', 1000, 'reviews-1000'],
    ['certificates', 1, 'first-certificate'],
  ];
  for (const [fact, at, id] of thresholds) {
    it(`earns ${id} at ${String(at)} ${fact}, not one below`, () => {
      expect(rules.earned({ ...none, [fact]: at })).toContain(id);
      expect(rules.earned({ ...none, [fact]: at - 1 })).not.toContain(id);
    });
  }

  it('lists everything earned in table order', () => {
    const all = rules.earned({
      lessonsDone: 50,
      chaptersDone: 1,
      booksDone: 1,
      assignments: 1,
      challenges: 1,
      bestStreak: 100,
      reviews: 1000,
      certificates: 1,
    });
    expect(all).toEqual(ACHIEVEMENTS.map((a) => a.id));
  });

  it('carries the approved titles and descriptions', () => {
    expect(ACHIEVEMENTS.map((a) => [a.id, a.title, a.description])).toEqual([
      ['first-lesson', 'First steps', 'Finish a lesson.'],
      ['first-chapter', 'Chapter closed', 'Finish every lesson in a chapter.'],
      ['first-book', 'Cover to cover', 'Finish every lesson in a course.'],
      ['lessons-50', 'Fifty lessons', 'Finish 50 lessons.'],
      ['first-assignment', 'Handed in', 'Submit an assignment.'],
      ['first-challenge', 'Up for a challenge', 'Take a weekly challenge.'],
      ['streak-7', 'A week in a row', 'Keep a 7-day streak.'],
      ['streak-30', 'A month in a row', 'Keep a 30-day streak.'],
      ['streak-100', 'A hundred days', 'Keep a 100-day streak.'],
      ['reviews-100', 'A hundred reviews', 'Review 100 cards.'],
      ['reviews-1000', 'A thousand reviews', 'Review 1,000 cards.'],
      ['first-certificate', 'Certified', 'Claim a certificate.'],
    ]);
  });
});
