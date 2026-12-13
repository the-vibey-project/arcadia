// Practice answer keys: built from practice.yaml at build time, kept in the private bucket and
// read on the server, so no answer reaches a browser before the learner has answered.
// GradeCheck checks access before it reads a key, so a locked lesson's answers never leave
// the bucket, and keeps only a signed-in learner's first attempt at each check: the one a
// grade can count.
import { AccessPolicy, type AccessPolicyInterface, type LessonPractice } from '@arcadia/domain';
import { isLessonId } from './billing';
import type {
  BillingClockInterface,
  BillingStoreInterface,
} from './interfaces/billing-ports.interface';
import type {
  CheckAttemptsInterface,
  GradeCheckInput,
  GradeCheckResult,
  PracticeKey,
  PracticeKeysInterface,
} from './interfaces/practice-ports.interface';

/** Where a lesson's practice key lives in the private bucket. */
export const practiceKeyPath = (lessonId: string) => `keys/${lessonId}.json`;

/** The private half of a lesson's practice, without the quotes it was reviewed against. */
export const practiceKeyOf = (practice: LessonPractice): PracticeKey => ({
  lessonId: practice.lessonId,
  checks: practice.checks.map(({ answer, explain }) => ({ answer, explain })),
  cards: practice.cards.map(({ front, back }) => ({ front, back })),
  exam: practice.exam.map(({ prompt, choices, answer, explain }) => ({
    prompt,
    choices,
    answer,
    explain,
  })),
});

/** A check's identity: the lesson and its 0-based place there. */
export const checkIdOf = (lessonId: string, index: number) => `${lessonId}#${String(index)}`;

export class GradeCheck {
  constructor(
    private readonly keys: PracticeKeysInterface,
    private readonly attempts: CheckAttemptsInterface,
    private readonly store: Pick<BillingStoreInterface, 'entitlement'>,
    private readonly clock: BillingClockInterface,
    private readonly access: AccessPolicyInterface = new AccessPolicy(),
    /** Told when an attempt could not be stored; the learner still gets the verdict. */
    private readonly report: (error: unknown) => void = () => undefined,
  ) {}

  async execute(input: GradeCheckInput): Promise<GradeCheckResult> {
    if (!isLessonId(input.lessonId)) return { status: 'not_found' };
    let check: PracticeKey['checks'][number] | undefined;
    try {
      if (!input.free && !(await this.hasPro(input.userId))) return { status: 'locked' };
      check = (await this.keys.open(input.lessonId))?.checks[input.index];
    } catch {
      return { status: 'unavailable' };
    }
    if (!check) return { status: 'not_found' };
    const correct = input.choice === check.answer;
    const firstAttempt = input.userId !== null && (await this.record(input.userId, input, correct));
    return {
      status: 'graded',
      correct,
      answer: check.answer,
      explain: check.explain,
      firstAttempt,
    };
  }

  private async hasPro(userId: string | null): Promise<boolean> {
    if (userId === null) return false;
    return this.access.hasPro(await this.store.entitlement(userId), this.clock.today());
  }

  /**
   * Stores a first attempt. The verdict needs only the key, so a failed write (D1 past its
   * daily limit, an account deleted mid-session) is reported and the answer still graded.
   */
  private async record(userId: string, input: GradeCheckInput, correct: boolean): Promise<boolean> {
    try {
      return await this.attempts.recordFirst(
        userId,
        checkIdOf(input.lessonId, input.index),
        correct,
        this.clock.now(),
      );
    } catch (error) {
      this.report(error);
      return false;
    }
  }
}
