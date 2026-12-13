import { describe, expect, it } from 'vitest';
import { instant } from '@arcadia/domain';
import {
  EarnXp,
  OpenQuiz,
  SubmitQuiz,
  type AssignmentKey,
  type AssignmentKeysInterface,
  type QuizAssignment,
} from '../src';
import { FakeClock, MemoryActivity, MemoryLearners } from './habit.test';
import { MemoryAttempts, MemorySignedSet } from './assessment-doubles';

const T = '2026-12-12T12:00:00.000Z';
const at = (h: number) => instant(new Date(Date.parse(T) + h * 3_600_000).toISOString());

const quizKey = (over: Partial<QuizAssignment> = {}): QuizAssignment => ({
  id: 'b/quiz',
  book: 'b',
  kind: 'quiz',
  reviewed: true,
  title: 'Week 1 quiz',
  hours: 0.5,
  scenario: 'A team ships a Worker.',
  questions: Array.from({ length: 6 }, (_, i) => ({
    prompt: `Q${String(i)}`,
    choices: ['a', 'b', 'c'],
    answer: i % 3,
    quote: `secret quote ${String(i)}`,
  })),
  ...over,
});

class Keys implements AssignmentKeysInterface {
  constructor(public all: readonly AssignmentKey[]) {}
  open(id: string) {
    return Promise.resolve(this.all.find((a) => a.id === id) ?? null);
  }
}

const setup = (key: QuizAssignment = quizKey()) => {
  const clock = new FakeClock(at(0));
  const learners = new MemoryLearners();
  const activity = new MemoryActivity();
  const attempts = new MemoryAttempts();
  const keys = new Keys([key]);
  const signed = new MemorySignedSet();
  const open = new OpenQuiz(keys, attempts, signed, clock);
  const errors: unknown[] = [];
  const submit = new SubmitQuiz(
    keys,
    attempts,
    signed,
    clock,
    new EarnXp(activity, learners, clock),
    (e) => errors.push(e),
  );
  return { clock, attempts, activity, keys, signed, open, submit, errors };
};

/** The right answer for a served id (`<assignment>#<index>`). */
const right = (ids: readonly string[]) => ids.map((id) => Number(id.split('#')[1]) % 3);

const opened = async (open: OpenQuiz, userId = 'u1') => {
  const view = await open.run(userId, 'b/quiz');
  if (view.status !== 'open') throw new Error(view.status);
  return view;
};

describe('OpenQuiz', () => {
  it('serves every question with prompts and choices only', async () => {
    const { open } = setup();
    const view = await opened(open);
    expect(view.title).toBe('Week 1 quiz');
    expect(view.scenario).toBe('A team ships a Worker.');
    expect(view.best).toBeNull();
    expect(view.questions).toHaveLength(6);
    expect(new Set(view.questions.map((q) => q.id)).size).toBe(6);
    for (const q of view.questions) {
      expect(Object.keys(q).sort()).toEqual(['choices', 'id', 'prompt']);
    }
    expect(JSON.stringify(view)).not.toContain('secret quote');
  });

  it('keeps one order per learner and attempt, and another for another learner', async () => {
    const { open } = setup();
    const order = async (u: string) => (await opened(open, u)).questions.map((q) => q.id);
    expect(await order('u1')).toEqual(await order('u1'));
    expect(await order('u1')).not.toEqual(await order('u2'));
  });

  it('leaves the scenario out when the quiz has none', async () => {
    const { open } = setup(quizKey({ scenario: undefined }));
    expect(await opened(open)).not.toHaveProperty('scenario');
  });

  it('is not found for a missing or unreviewed quiz', async () => {
    expect(await setup().open.run('u1', 'b/none')).toEqual({ status: 'not_found' });
    expect(await setup(quizKey({ reviewed: false })).open.run('u1', 'b/quiz')).toEqual({
      status: 'not_found',
    });
  });

  it('tells a learner who just scored when the quiz reopens, then reopens it', async () => {
    const { open, submit, clock } = setup();
    const view = await opened(open);
    await submit.run('u1', 'b/quiz', view.token, right(view.questions.map((q) => q.id)));
    clock.at = at(1);
    expect(await open.run('u1', 'b/quiz')).toEqual({ status: 'wait', until: at(24), best: 100 });
    clock.at = at(24);
    const again = await opened(open);
    expect(again.best).toBe(100);
  });
});

describe('SubmitQuiz', () => {
  it('scores counts only, keeps the best and awards XP on the first attempt only', async () => {
    const { open, submit, clock, activity, attempts } = setup();
    const first = await opened(open);
    const ids = first.questions.map((q) => q.id);
    const answers = right(ids).map((a, i) => (i < 4 ? a : (a + 1) % 3));
    expect(await submit.run('u1', 'b/quiz', first.token, answers)).toEqual({
      status: 'scored',
      score: 67,
      best: 67,
      correct: 4,
      asked: 6,
    });
    const xpAfterFirst = [...activity.rows.values()].reduce((n, r) => n + r.xp, 0);
    expect(xpAfterFirst).toBeGreaterThan(0);

    clock.at = at(25);
    const second = await opened(open);
    expect(
      await submit.run('u1', 'b/quiz', second.token, right(second.questions.map((q) => q.id))),
    ).toMatchObject({ score: 100, best: 100 });
    clock.at = at(50);
    const third = await opened(open);
    const wrong = right(third.questions.map((q) => q.id)).map((a) => (a + 1) % 3);
    expect(await submit.run('u1', 'b/quiz', third.token, wrong)).toMatchObject({
      score: 0,
      best: 100,
    });
    expect([...activity.rows.values()].reduce((n, r) => n + r.xp, 0)).toBe(xpAfterFirst);
    expect(attempts.quizzes.get('u1|b/quiz')?.attempts).toBe(3);
  });

  it('refuses a retry seconds later with the reopen time, best unchanged', async () => {
    const { open, submit, clock, attempts } = setup();
    const view = await opened(open);
    const answers = right(view.questions.map((q) => q.id));
    await submit.run('u1', 'b/quiz', view.token, answers);
    clock.at = instant(new Date(Date.parse(at(0)) + 5_000).toISOString());
    const bad = answers.map((a) => (a + 1) % 3);
    expect(await submit.run('u1', 'b/quiz', view.token, bad)).toEqual({
      status: 'wait',
      until: at(24),
    });
    expect(attempts.quizzes.get('u1|b/quiz')).toEqual({
      best: 100,
      attempts: 1,
      lastAttemptAt: at(0),
    });
  });

  it('answers wait, not an error, when another tab records first', async () => {
    const { open, submit, attempts } = setup();
    const view = await opened(open);
    const read = attempts.quiz.bind(attempts);
    let calls = 0;
    attempts.quiz = (userId: string, id: string) => {
      calls += 1;
      if (calls === 1) {
        void attempts.recordQuiz(userId, id, 40, at(0), at(-24));
        return Promise.resolve(null);
      }
      return read(userId, id);
    };
    expect(
      await submit.run('u1', 'b/quiz', view.token, right(view.questions.map((q) => q.id))),
    ).toEqual({ status: 'wait', until: at(24) });
  });

  it('treats a forged POST as invalid and records nothing', async () => {
    const { open, submit, attempts, signed } = setup();
    const view = await opened(open);
    const answers = right(view.questions.map((q) => q.id));
    const invalid = { status: 'invalid' };
    // A token that was never issued, and one that is not a string.
    expect(await submit.run('u1', 'b/quiz', 'forged', answers)).toEqual(invalid);
    expect(await submit.run('u1', 'b/quiz', null, answers)).toEqual(invalid);
    // Another learner's token.
    expect(await submit.run('u2', 'b/quiz', view.token, answers)).toEqual(invalid);
    // A token for another assignment, or another kind of set.
    const other = await signed.issue('quiz', 'u1', 'b/other', ['b/other#0']);
    expect(await submit.run('u1', 'b/quiz', other, answers)).toEqual(invalid);
    const final = await signed.issue(
      'final',
      'u1',
      'b/quiz',
      view.questions.map((q) => q.id),
    );
    expect(await submit.run('u1', 'b/quiz', final, answers)).toEqual(invalid);
    // Ids that were never served (a signed set for ids the quiz does not have).
    const ghost = await signed.issue('quiz', 'u1', 'b/quiz', ['b/quiz#0', 'b/quiz#99']);
    expect(await submit.run('u1', 'b/quiz', ghost, [0, 0])).toEqual(invalid);
    // Answers that do not fit the set.
    expect(await submit.run('u1', 'b/quiz', view.token, answers.slice(1))).toEqual(invalid);
    expect(
      await submit.run(
        'u1',
        'b/quiz',
        view.token,
        answers.map(() => 7),
      ),
    ).toEqual(invalid);
    expect(attempts.quizzes.size).toBe(0);
  });

  it('treats an expired token as invalid', async () => {
    const { open, submit, signed, attempts } = setup();
    const view = await opened(open);
    // The real signer answers null for an expired token; the double does the same on demand.
    signed.open = () => Promise.resolve(null);
    expect(
      await submit.run('u1', 'b/quiz', view.token, right(view.questions.map((q) => q.id))),
    ).toEqual({ status: 'invalid' });
    expect(attempts.quizzes.size).toBe(0);
  });

  it('is invalid when the quiz left the bucket or was unpublished', async () => {
    const { open, submit, keys, attempts } = setup();
    const view = await opened(open);
    keys.all = [];
    expect(
      await submit.run('u1', 'b/quiz', view.token, right(view.questions.map((q) => q.id))),
    ).toEqual({ status: 'invalid' });
    expect(attempts.quizzes.size).toBe(0);
  });

  it('never fails because XP could not be written', async () => {
    const { open, submit, activity, errors } = setup();
    activity.add = () => Promise.reject(new Error('D1 down'));
    const view = await opened(open);
    const result = await submit.run(
      'u1',
      'b/quiz',
      view.token,
      right(view.questions.map((q) => q.id)),
    );
    expect(result.status).toBe('scored');
    expect(errors).toHaveLength(1);
  });
});
