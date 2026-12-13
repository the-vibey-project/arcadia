// A quiz assignment, graded instantly (the quiz-assignments plan): every question of the quiz is
// served in an order fixed by the learner, the assignment and the attempt, and the set is signed
// so the server grades exactly what it served. One attempt a day (the final's rule), best score
// kept, counts only in the result. Pro only: the route checks the plan.
import {
  RETAKE_HOURS,
  SeededOrder,
  type Instant,
  type SeededOrderInterface,
} from '@arcadia/domain';
import { answersFor } from './challenge';
import type { EarnXp } from './habit';
import type { InstantClockInterface } from './interfaces/account-ports.interface';
import type {
  AssignmentKeysInterface,
  QuizAssignment,
} from './interfaces/assignment-ports.interface';
import type {
  AssessmentStoreInterface,
  QuizItem,
  QuizResult,
  QuizView,
  SignedSetInterface,
} from './interfaces/assessment-ports.interface';

const RETAKE_MS = RETAKE_HOURS * 3_600_000;
const shift = (at: Instant, ms: number) => new Date(Date.parse(at) + ms).toISOString() as Instant;

/** A served question's id: its place in the stored quiz, so a signed set stays small. */
const idOf = (assignmentId: string, index: number) => `${assignmentId}#${String(index)}`;

/** The quiz as the grader's item list, in stored order; null when it is not an open quiz. */
async function quizOf(
  keys: AssignmentKeysInterface,
  assignmentId: string,
): Promise<{ quiz: QuizAssignment; items: QuizItem[] } | null> {
  const key = await keys.open(assignmentId);
  if (!key?.reviewed) return null;
  const items = key.questions.map((q, i) => ({
    id: idOf(assignmentId, i),
    lessonId: assignmentId,
    prompt: q.prompt,
    choices: q.choices,
    answer: q.answer,
    explain: '',
  }));
  return { quiz: key, items };
}

export class OpenQuiz {
  constructor(
    private readonly keys: AssignmentKeysInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly signed: SignedSetInterface,
    private readonly clock: InstantClockInterface,
    private readonly seeded: SeededOrderInterface = new SeededOrder(),
  ) {}

  async run(userId: string, assignmentId: string): Promise<QuizView> {
    const [found, last] = await Promise.all([
      quizOf(this.keys, assignmentId),
      this.attempts.quiz(userId, assignmentId),
    ]);
    if (!found) return { status: 'not_found' };
    if (last) {
      const until = shift(last.lastAttemptAt, RETAKE_MS);
      if (until > this.clock.now()) return { status: 'wait', until, best: last.best };
    }
    const served = this.seeded.order(
      found.items,
      `${userId}:${assignmentId}:${String(last?.attempts ?? 0)}`,
    );
    const token = await this.signed.issue(
      'quiz',
      userId,
      assignmentId,
      served.map((i) => i.id),
    );
    return {
      status: 'open',
      token,
      title: found.quiz.title,
      ...(found.quiz.scenario === undefined ? {} : { scenario: found.quiz.scenario }),
      questions: served.map(({ id, prompt, choices }) => ({ id, prompt, choices })),
      best: last?.best ?? null,
    };
  }
}

export class SubmitQuiz {
  constructor(
    private readonly keys: AssignmentKeysInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly signed: SignedSetInterface,
    private readonly clock: InstantClockInterface,
    private readonly xp: EarnXp,
    /** Told when XP could not be written; the score still stands. */
    private readonly report: (error: unknown) => void,
  ) {}

  async run(
    userId: string,
    assignmentId: string,
    token: unknown,
    raw: unknown,
  ): Promise<QuizResult> {
    const invalid = { status: 'invalid' } as const;
    if (typeof token !== 'string') return invalid;
    const set = await this.signed.open(token, 'quiz', userId);
    if (set?.scope !== assignmentId) return invalid;
    const found = await quizOf(this.keys, assignmentId);
    if (!found) return invalid;
    const byId = new Map(found.items.map((i) => [i.id, i]));
    const items = set.ids.map((id) => byId.get(id));
    if (items.some((i) => i === undefined)) return invalid;
    const answers = answersFor(items as QuizItem[], raw);
    if (!answers) return invalid;

    const asked = answers.length;
    const correct = answers.filter((a, i) => a === (items[i] as QuizItem).answer).length;
    const score = Math.round((100 * correct) / asked);
    const before = await this.attempts.quiz(userId, assignmentId);
    const now = this.clock.now();
    if (
      !(await this.attempts.recordQuiz(userId, assignmentId, score, now, shift(now, -RETAKE_MS)))
    ) {
      // Refused only because an attempt exists within the last day, perhaps one another tab
      // recorded after `before` was read: read it again rather than trust the earlier read.
      const stored = (await this.attempts.quiz(userId, assignmentId)) as { lastAttemptAt: Instant };
      return { status: 'wait', until: shift(stored.lastAttemptAt, RETAKE_MS) };
    }
    if (!before) {
      try {
        await this.xp.run(userId, 'assignment');
      } catch (error) {
        this.report(error);
      }
    }
    return { status: 'scored', score, best: Math.max(before?.best ?? 0, score), correct, asked };
  }
}
