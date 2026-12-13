// The weekly challenge (spec §4, Plan 6 rulings 2–3): up to 10 reviewed checks from lessons the
// learner finished in the last 28 days, plus every lesson of a book they finished that still has
// fewer than 3 challenges (else a book finished long ago could never unlock its final; M5 Plan 6
// review, I4), one scored attempt per ISO week of their local day,
// counting toward every book it drew on. The served set is signed, not stored, so the server
// grades exactly what it served even if the pool grows before the learner submits.
import {
  CHALLENGES_TO_UNLOCK,
  CHALLENGE_MIN,
  CHALLENGE_WINDOW_DAYS,
  ChallengePolicy,
  IsoWeek,
  type ChallengePolicyInterface,
  type Instant,
  type IsoWeekInterface,
} from '@arcadia/domain';
import type { EarnXp } from './habit';
import type { ProgressStoreInterface } from './interfaces/account-ports.interface';
import type {
  AssessmentStoreInterface,
  ChallengeBankInterface,
  ChallengeResult,
  ChallengeView,
  CourseFacts,
  CourseFactsInterface,
  ItemResult,
  QuizItem,
  SignedSetInterface,
} from './interfaces/assessment-ports.interface';
import type {
  LearnerClockInterface,
  LearnerStoreInterface,
  ReviewAccess,
} from './interfaces/habit-ports.interface';

const DAY_MS = 86_400_000;
const bookOf = (id: string) => id.split('/', 1)[0] as string;

/** The learner's current ISO week, from their own time zone (UTC when unknown). */
async function currentWeek(
  userId: string,
  learners: LearnerStoreInterface,
  clock: LearnerClockInterface,
  weeks: IsoWeekInterface,
): Promise<string> {
  const zone = (await learners.timeZone(userId)) ?? 'UTC';
  return weeks.of(clock.localDay(clock.now(), zone));
}

/** Each book's challenge bank, read once. */
async function banksFor(
  bank: ChallengeBankInterface,
  books: readonly string[],
): Promise<Map<string, Readonly<Record<string, readonly QuizItem[]>>>> {
  const read = await Promise.all(books.map(async (b) => [b, await bank.book(b)] as const));
  return new Map(read);
}

/** The served items by id, from the banks; null when any of them is no longer there. */
async function itemsFor(
  bank: ChallengeBankInterface,
  ids: readonly string[],
): Promise<QuizItem[] | null> {
  const banks = await banksFor(bank, [...new Set(ids.map(bookOf))]);
  const items: QuizItem[] = [];
  for (const id of ids) {
    const lessonId = id.slice(0, id.lastIndexOf('#'));
    const bankOf = banks.get(bookOf(id)) as Readonly<Record<string, readonly QuizItem[]>>;
    const item = bankOf[lessonId]?.find((q) => q.id === id);
    if (!item) return null;
    items.push(item);
  }
  return items;
}

/** The answers, when they are one whole choice index per item; null otherwise. */
export function answersFor(items: readonly QuizItem[], answers: unknown): number[] | null {
  if (!Array.isArray(answers) || answers.length !== items.length) return null;
  const valid = answers.every(
    (a: unknown, i) =>
      Number.isInteger(a) &&
      (a as number) >= 0 &&
      (a as number) < (items[i] as QuizItem).choices.length,
  );
  return valid ? (answers as number[]) : null;
}

/** Each item's verdict, answer and explanation. */
export const resultsOf = (items: readonly QuizItem[], answers: readonly number[]): ItemResult[] =>
  items.map((item, i) => ({
    id: item.id,
    correct: answers[i] === item.answer,
    answer: item.answer,
    explain: item.explain,
  }));

export class OpenChallenge {
  constructor(
    private readonly progress: ProgressStoreInterface,
    private readonly bank: ChallengeBankInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly signed: SignedSetInterface,
    private readonly learners: LearnerStoreInterface,
    private readonly clock: LearnerClockInterface,
    private readonly facts: CourseFactsInterface,
    private readonly policy: ChallengePolicyInterface = new ChallengePolicy(),
    private readonly weeks: IsoWeekInterface = new IsoWeek(),
  ) {}

  /** Lessons of the books the learner finished whose final still waits for challenges. */
  private async unfinishedBusiness(userId: string, done: ReadonlySet<string>): Promise<string[]> {
    const finished = [...new Set([...done].map(bookOf))]
      .map((book) => this.facts.of(book))
      .filter(
        (course): course is CourseFacts =>
          course !== null && course.lessonIds.every((id) => done.has(id)),
      );
    const short = await Promise.all(
      finished.map(async (course) => {
        const counted = await this.attempts.challengeScores(userId, course.book);
        return counted.length < CHALLENGES_TO_UNLOCK ? course.lessonIds : [];
      }),
    );
    return short.flat();
  }

  async run(userId: string, access: ReviewAccess): Promise<ChallengeView> {
    const week = await currentWeek(userId, this.learners, this.clock, this.weeks);
    const taken = await this.attempts.challenge(userId, week);
    if (taken) return { status: 'taken', week, score: taken.score };

    const since = new Date(Date.parse(this.clock.now()) - CHALLENGE_WINDOW_DAYS * DAY_MS);
    const done = await this.progress.list(userId);
    const windowed = done
      .filter((c) => c.completedAt >= (since.toISOString() as Instant))
      .map((c) => c.lessonId);
    const older = await this.unfinishedBusiness(userId, new Set(done.map((c) => c.lessonId)));
    const recent = [...new Set([...windowed, ...older])].filter((id) => access.canReview(id));
    const banks = await banksFor(this.bank, [...new Set(recent.map(bookOf))]);
    const pool = recent.flatMap((lessonId) =>
      // Every book was read just above; a lesson without reviewed checks has no entry.
      (
        (banks.get(bookOf(lessonId)) as Readonly<Record<string, readonly QuizItem[]>>)[lessonId] ??
        []
      ).map((q) => ({ item: q, book: bookOf(q.id) })),
    );
    const ids = this.policy.pick(
      pool.map(({ item, book }) => ({ id: item.id, book })),
      `${userId}:${week}`,
    );
    if (ids.length === 0) return { status: 'too_few', have: pool.length, need: CHALLENGE_MIN };

    const byId = new Map(pool.map(({ item }) => [item.id, item]));
    const token = await this.signed.issue('challenge', userId, week, ids);
    return {
      status: 'open',
      week,
      token,
      questions: ids.map((id) => {
        const { prompt, choices } = byId.get(id) as QuizItem;
        return { id, prompt, choices };
      }),
    };
  }
}

export class SubmitChallenge {
  constructor(
    private readonly bank: ChallengeBankInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly signed: SignedSetInterface,
    private readonly learners: LearnerStoreInterface,
    private readonly clock: LearnerClockInterface,
    private readonly xp: EarnXp,
    /** Told when XP could not be written; the score still stands. */
    private readonly report: (error: unknown) => void,
    private readonly policy: ChallengePolicyInterface = new ChallengePolicy(),
    private readonly weeks: IsoWeekInterface = new IsoWeek(),
  ) {}

  async run(userId: string, token: unknown, raw: unknown): Promise<ChallengeResult> {
    const invalid = { status: 'invalid' } as const;
    if (typeof token !== 'string') return invalid;
    const set = await this.signed.open(token, 'challenge', userId);
    const week = await currentWeek(userId, this.learners, this.clock, this.weeks);
    if (set?.scope !== week) return invalid;
    const items = await itemsFor(this.bank, set.ids);
    const answers = items && answersFor(items, raw);
    if (!items || !answers) return invalid;

    const results = resultsOf(items, answers);
    const score = this.policy.score(results.filter((r) => r.correct).length, results.length);
    const books = this.policy.books(set.ids);
    if (!(await this.attempts.recordChallenge(userId, week, score, books, this.clock.now()))) {
      // Not stored because this week's is: it exists.
      const stored = (await this.attempts.challenge(userId, week)) as { score: number };
      return { status: 'taken', score: stored.score };
    }
    try {
      await this.xp.run(userId, 'challenge');
    } catch (error) {
      this.report(error);
    }
    return { status: 'scored', week, score, books, results };
  }
}
