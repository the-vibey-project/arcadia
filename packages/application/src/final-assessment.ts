// The final assessment (spec §2, Plan 6 ruling 4): it unlocks once every lesson of the book is
// complete and 3 weekly challenges drew on it; it serves the book's reviewed exam items (at most
// 40, in an order fixed by the learner, the book and the attempt) and records at most one
// attempt a day, keeping the best score. Pro only: the route checks the plan.
import {
  AssessmentPolicy,
  FINAL_MAX_ITEMS,
  RETAKE_HOURS,
  SeededOrder,
  type AssessmentPolicyInterface,
  type Instant,
  type SeededOrderInterface,
} from '@arcadia/domain';
import { answersFor } from './challenge';
import type { EarnXp } from './habit';
import type {
  InstantClockInterface,
  ProgressStoreInterface,
} from './interfaces/account-ports.interface';
import type {
  AssessmentStoreInterface,
  CourseFactsInterface,
  ExamBankInterface,
  FinalResult,
  FinalView,
  QuizItem,
  SignedSetInterface,
} from './interfaces/assessment-ports.interface';

const RETAKE_MS = RETAKE_HOURS * 3_600_000;
const shift = (at: Instant, ms: number) => new Date(Date.parse(at) + ms).toISOString() as Instant;

export class OpenFinal {
  constructor(
    private readonly facts: CourseFactsInterface,
    private readonly progress: ProgressStoreInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly bank: ExamBankInterface,
    private readonly signed: SignedSetInterface,
    private readonly clock: InstantClockInterface,
    private readonly policy: AssessmentPolicyInterface = new AssessmentPolicy(),
    private readonly seeded: SeededOrderInterface = new SeededOrder(),
  ) {}

  async run(userId: string, book: string): Promise<FinalView> {
    const course = this.facts.of(book);
    if (!course) return { status: 'not_found' };
    const [items, done, challenges, last] = await Promise.all([
      this.bank.book(book),
      this.progress.list(userId),
      this.attempts.challengeScores(userId, book),
      this.attempts.final(userId, book),
    ]);
    if (items.length === 0) return { status: 'not_found' };
    const finished = new Set(done.map((c) => c.lessonId));
    const gate = this.policy.gate({
      lessonsTotal: course.lessonIds.length,
      lessonsDone: course.lessonIds.filter((id) => finished.has(id)).length,
      challenges: challenges.length,
      firstChallengeAt: challenges[0]?.at ?? null,
      lastAttemptAt: last?.lastAttemptAt ?? null,
      now: this.clock.now(),
    });
    if (gate.status === 'locked') {
      return {
        status: 'locked',
        lessonsLeft: gate.lessonsLeft,
        challengesLeft: gate.challengesLeft,
        ...(gate.opensAt ? { opensAt: gate.opensAt } : {}),
      };
    }
    if (gate.status === 'wait') {
      // A wait follows an attempt, so there is a best score.
      return { status: 'wait', until: gate.until, best: (last as { best: number }).best };
    }
    const served = this.seeded
      .order(items, `${userId}:${book}:${String(last?.attempts ?? 0)}`)
      .slice(0, FINAL_MAX_ITEMS);
    const token = await this.signed.issue(
      'final',
      userId,
      book,
      served.map((i) => i.id),
    );
    return {
      status: 'open',
      token,
      items: served.map(({ id, prompt, choices }) => ({ id, prompt, choices })),
      best: last?.best ?? null,
    };
  }
}

export class SubmitFinal {
  constructor(
    private readonly bank: ExamBankInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly signed: SignedSetInterface,
    private readonly clock: InstantClockInterface,
    private readonly xp: EarnXp,
    /** Told when XP could not be written; the score still stands. */
    private readonly report: (error: unknown) => void,
  ) {}

  async run(userId: string, book: string, token: unknown, raw: unknown): Promise<FinalResult> {
    const invalid = { status: 'invalid' } as const;
    if (typeof token !== 'string') return invalid;
    const set = await this.signed.open(token, 'final', userId);
    if (set?.scope !== book) return invalid;
    const byId = new Map((await this.bank.book(book)).map((i) => [i.id, i]));
    const items = set.ids.map((id) => byId.get(id));
    if (items.some((i) => i === undefined)) return invalid;
    const answers = answersFor(items as QuizItem[], raw);
    if (!answers) return invalid;

    const asked = answers.length;
    const correct = answers.filter((a, i) => a === (items[i] as QuizItem).answer).length;
    const score = Math.round((100 * correct) / asked);
    const before = await this.attempts.final(userId, book);
    const now = this.clock.now();
    if (!(await this.attempts.recordFinal(userId, book, score, now, shift(now, -RETAKE_MS)))) {
      // Refused only because an attempt exists within the last day, perhaps one another tab
      // recorded after `before` was read: read it again rather than trust the earlier read.
      const stored = (await this.attempts.final(userId, book)) as { lastAttemptAt: Instant };
      return { status: 'wait', until: shift(stored.lastAttemptAt, RETAKE_MS) };
    }
    if (!before) {
      try {
        await this.xp.run(userId, 'final_assessment');
      } catch (error) {
        this.report(error);
      }
    }
    return { status: 'scored', score, best: Math.max(before?.best ?? 0, score), correct, asked };
  }
}
