// Achievements (spec §4), derived on every read and never stored: three reads (finished lessons,
// activity days, one count statement), then the domain's rules decide.
import {
  ACHIEVEMENTS,
  AchievementRules,
  StreakCalculator,
  type AchievementId,
  type AchievementRulesInterface,
  type StreakCalculatorInterface,
} from '@arcadia/domain';
import type { ProgressStoreInterface } from './interfaces/account-ports.interface';
import type {
  AchievementCountsInterface,
  ActivityStoreInterface,
  ChapterIndexInterface,
} from './interfaces/habit-ports.interface';

export interface AchievementView {
  readonly id: AchievementId;
  readonly title: string;
  readonly description: string;
  readonly earned: boolean;
}

export class DescribeAchievements {
  constructor(
    private readonly progress: ProgressStoreInterface,
    private readonly activity: ActivityStoreInterface,
    private readonly counts: AchievementCountsInterface,
    private readonly index: ChapterIndexInterface,
    private readonly rules: AchievementRulesInterface = new AchievementRules(),
    private readonly streak: StreakCalculatorInterface = new StreakCalculator(),
  ) {}

  async run(userId: string): Promise<readonly AchievementView[]> {
    const [done, days, counts] = await Promise.all([
      this.progress.list(userId),
      this.activity.days(userId),
      this.counts.counts(userId),
    ]);
    const finished = new Set(done.map((c) => c.lessonId));
    // A chapter without lessons is never finished: every() of nothing would say it is.
    const chapters = this.index
      .chapters()
      .filter((c) => c.lessonIds.length > 0)
      .map((c) => ({ book: c.book, done: c.lessonIds.every((id) => finished.has(id)) }));
    const books = new Map<string, boolean>();
    for (const c of chapters) books.set(c.book, (books.get(c.book) ?? true) && c.done);
    const earned = new Set(
      this.rules.earned({
        lessonsDone: finished.size,
        chaptersDone: chapters.filter((c) => c.done).length,
        booksDone: [...books.values()].filter(Boolean).length,
        assignments: counts.assignments,
        challenges: counts.challenges,
        bestStreak: this.streak.best(days.filter((d) => d.streak).map((d) => d.day)),
        reviews: days.reduce((sum, d) => sum + d.reviews, 0),
        certificates: counts.certificates,
      }),
    );
    return ACHIEVEMENTS.map((a) => ({ ...a, earned: earned.has(a.id) }));
  }
}
