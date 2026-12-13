// XP for what a learner does. Values are the builder's to tune (spec §4); Plan 4 rulings set
// these; Plans 5 and 6 added assignments, challenges and the final assessment.
import type { ReviewRating, XpEvent, XpRulesInterface } from './interfaces/habit.interface';

const XP: Readonly<Record<XpEvent, number>> = {
  lesson: 10,
  check: 5,
  review_card: 1,
  // A learner's first attempt at an assignment quiz (Plan 5 ruling 13).
  assignment: 50,
  // A week's scored challenge, and a book's first final assessment attempt (Plan 6 ruling 8).
  challenge: 30,
  final_assessment: 100,
};

export class XpRules implements XpRulesInterface {
  award(event: XpEvent, count = 1): number {
    return XP[event] * count;
  }
}

export const isReviewRating = (value: unknown): value is ReviewRating =>
  value === 1 || value === 2 || value === 3 || value === 4;
