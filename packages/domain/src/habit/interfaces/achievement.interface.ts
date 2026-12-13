export type AchievementId =
  | 'first-lesson'
  | 'first-chapter'
  | 'first-book'
  | 'lessons-50'
  | 'first-assignment'
  | 'first-challenge'
  | 'streak-7'
  | 'streak-30'
  | 'streak-100'
  | 'reviews-100'
  | 'reviews-1000'
  | 'first-certificate';

export interface Achievement {
  readonly id: AchievementId;
  readonly title: string;
  readonly description: string;
}

/** What a learner has done, counted from their record. */
export interface AchievementFacts {
  readonly lessonsDone: number;
  /** Chapters with every lesson finished. */
  readonly chaptersDone: number;
  /** Books with every lesson finished. */
  readonly booksDone: number;
  /** Distinct assignments submitted. */
  readonly assignments: number;
  /** Scored weekly challenges. */
  readonly challenges: number;
  /** The longest streak ever reached. */
  readonly bestStreak: number;
  /** Cards reviewed, all days together. */
  readonly reviews: number;
  readonly certificates: number;
}

export interface AchievementRulesInterface {
  /** The achievements these facts earn, in table order. */
  earned(facts: AchievementFacts): readonly AchievementId[];
}
