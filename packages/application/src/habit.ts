// XP, the streak and the learner's time zone. XP lands on the learner's local day in
// `activity_day`; the streak and freezes are derived from those days on read (domain
// StreakCalculator), so nothing about them is ever stored.
import {
  LevelCurve,
  StreakCalculator,
  XpRules,
  type LevelCurveInterface,
  type StreakCalculatorInterface,
  type XpEvent,
  type XpRulesInterface,
} from '@arcadia/domain';
import type {
  ActivityStoreInterface,
  Habit,
  LearnerClockInterface,
  LearnerStoreInterface,
} from './interfaces/habit-ports.interface';

const UTC = 'UTC';
const MAX_ZONE = 64;

export class EarnXp {
  constructor(
    private readonly activity: ActivityStoreInterface,
    private readonly learners: LearnerStoreInterface,
    private readonly clock: LearnerClockInterface,
    private readonly rules: XpRulesInterface = new XpRules(),
  ) {}

  /** The XP added (0 writes nothing). A check earns XP but does not count the day. */
  async run(userId: string, event: XpEvent, count = 1): Promise<number> {
    const xp = this.rules.award(event, count);
    if (xp <= 0) return 0;
    const reviews = event === 'review_card' ? count : 0;
    await this.activity.add(userId, await this.today(userId), xp, event !== 'check', reviews);
    return xp;
  }

  /** Cards this learner has reviewed on their own today. */
  async reviewedToday(userId: string): Promise<number> {
    return this.activity.reviewsOn(userId, await this.today(userId));
  }

  private async today(userId: string) {
    const zone = (await this.learners.timeZone(userId)) ?? UTC;
    return this.clock.localDay(this.clock.now(), zone);
  }
}

export class DescribeHabit {
  constructor(
    private readonly activity: ActivityStoreInterface,
    private readonly learners: LearnerStoreInterface,
    private readonly clock: LearnerClockInterface,
    private readonly streak: StreakCalculatorInterface = new StreakCalculator(),
    private readonly curve: LevelCurveInterface = new LevelCurve(),
  ) {}

  async run(userId: string): Promise<Habit> {
    const [days, timeZone] = await Promise.all([
      this.activity.days(userId),
      this.learners.timeZone(userId),
    ]);
    const today = this.clock.localDay(this.clock.now(), timeZone ?? UTC);
    const state = this.streak.compute(
      days.filter((d) => d.streak).map((d) => d.day),
      today,
    );
    const xp = days.reduce((sum, d) => sum + d.xp, 0);
    return { ...state, ...this.curve.levelOf(xp), xp, timeZone };
  }
}

export class SetTimeZone {
  constructor(
    private readonly learners: LearnerStoreInterface,
    private readonly clock: LearnerClockInterface,
  ) {}

  /** Stores a real IANA zone (a write only when it changed); false, and nothing stored, otherwise. */
  async run(userId: string, zone: unknown): Promise<boolean> {
    if (typeof zone !== 'string' || zone === '' || zone.length > MAX_ZONE) return false;
    if (!this.clock.isTimeZone(zone)) return false;
    if ((await this.learners.timeZone(userId)) !== zone) {
      await this.learners.setTimeZone(userId, zone);
    }
    return true;
  }
}
