// Achievements (spec §4): about a dozen, derived on every read from what a learner has done and
// never stored. The titles and descriptions are the default copy (M5 Plan 7).
import type {
  Achievement,
  AchievementFacts,
  AchievementId,
  AchievementRulesInterface,
} from './interfaces/achievement.interface';

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-lesson', title: 'First steps', description: 'Finish a lesson.' },
  {
    id: 'first-chapter',
    title: 'Chapter closed',
    description: 'Finish every lesson in a chapter.',
  },
  { id: 'first-book', title: 'Cover to cover', description: 'Finish every lesson in a course.' },
  { id: 'lessons-50', title: 'Fifty lessons', description: 'Finish 50 lessons.' },
  { id: 'first-assignment', title: 'Handed in', description: 'Submit an assignment.' },
  { id: 'first-challenge', title: 'Up for a challenge', description: 'Take a weekly challenge.' },
  { id: 'streak-7', title: 'A week in a row', description: 'Keep a 7-day streak.' },
  { id: 'streak-30', title: 'A month in a row', description: 'Keep a 30-day streak.' },
  { id: 'streak-100', title: 'A hundred days', description: 'Keep a 100-day streak.' },
  { id: 'reviews-100', title: 'A hundred reviews', description: 'Review 100 cards.' },
  { id: 'reviews-1000', title: 'A thousand reviews', description: 'Review 1,000 cards.' },
  { id: 'first-certificate', title: 'Certified', description: 'Claim a certificate.' },
];

const RULES: Readonly<Record<AchievementId, (f: AchievementFacts) => boolean>> = {
  'first-lesson': (f) => f.lessonsDone >= 1,
  'first-chapter': (f) => f.chaptersDone >= 1,
  'first-book': (f) => f.booksDone >= 1,
  'lessons-50': (f) => f.lessonsDone >= 50,
  'first-assignment': (f) => f.assignments >= 1,
  'first-challenge': (f) => f.challenges >= 1,
  'streak-7': (f) => f.bestStreak >= 7,
  'streak-30': (f) => f.bestStreak >= 30,
  'streak-100': (f) => f.bestStreak >= 100,
  'reviews-100': (f) => f.reviews >= 100,
  'reviews-1000': (f) => f.reviews >= 1000,
  'first-certificate': (f) => f.certificates >= 1,
};

export class AchievementRules implements AchievementRulesInterface {
  earned(facts: AchievementFacts): readonly AchievementId[] {
    return ACHIEVEMENTS.filter((a) => RULES[a.id](facts)).map((a) => a.id);
  }
}
