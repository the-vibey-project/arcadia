import { describe, expect, it } from 'vitest';
import { instant, type Completion } from '@arcadia/domain';
import {
  EarnXp,
  OpenChallenge,
  SubmitChallenge,
  type ProgressStoreInterface,
  type ReviewAccess,
} from '../src';
import { FakeClock, MemoryActivity, MemoryLearners } from './habit.test';
import {
  MemoryAttempts,
  MemoryChallengeBank,
  MemoryFacts,
  MemorySignedSet,
  facts,
  quiz,
} from './assessment-doubles';

class Progress implements ProgressStoreInterface {
  constructor(public done: Completion[]) {}
  list() {
    return Promise.resolve(this.done);
  }
  add() {
    return Promise.resolve([]);
  }
}

const NOW = '2026-12-12T03:00:00.000Z';
const daysAgo = (d: number) => instant(new Date(Date.parse(NOW) - d * 86_400_000).toISOString());
const all: ReviewAccess = { canReview: () => true };

const setup = () => {
  const clock = new FakeClock(instant(NOW));
  const learners = new MemoryLearners();
  const activity = new MemoryActivity();
  const bank = new MemoryChallengeBank({
    a: { 'a/c/l1': quiz('a/c/l1', 4), 'a/c/l2': quiz('a/c/l2', 4), 'a/c/old': quiz('a/c/old', 4) },
    b: { 'b/c/l1': quiz('b/c/l1', 5) },
  });
  const progress = new Progress([
    { lessonId: 'a/c/l1', completedAt: daysAgo(1) },
    { lessonId: 'a/c/l2', completedAt: daysAgo(27) },
    { lessonId: 'a/c/old', completedAt: daysAgo(29) },
    { lessonId: 'b/c/l1', completedAt: daysAgo(3) },
    // Finished, but with no reviewed checks in its bank.
    { lessonId: 'a/c/no-checks', completedAt: daysAgo(2) },
  ]);
  const attempts = new MemoryAttempts();
  const signed = new MemorySignedSet();
  const known = new MemoryFacts({
    a: facts({ book: 'a', lessonIds: ['a/c/l1', 'a/c/l2', 'a/c/old', 'a/c/unread'] }),
    b: facts({ book: 'b', lessonIds: ['b/c/l1', 'b/c/l2'] }),
  });
  const open = new OpenChallenge(progress, bank, attempts, signed, learners, clock, known);
  const xp = new EarnXp(activity, learners, clock);
  const errors: unknown[] = [];
  const submit = new SubmitChallenge(bank, attempts, signed, learners, clock, xp, (e) =>
    errors.push(e),
  );
  return { clock, learners, activity, bank, progress, attempts, open, submit, errors, known };
};

/** The right answer to each served question, from the doubles' rule (answer = index mod 3). */
const rightAnswers = (ids: readonly string[]) => ids.map((id) => Number(id.split('#')[1]) % 3);

describe('OpenChallenge', () => {
  it('keeps a book finished long ago in the pool until it has 3 challenges', async () => {
    const { open, progress, known, attempts } = setup();
    progress.done = [{ lessonId: 'a/c/old', completedAt: daysAgo(60) }];
    expect(await open.run('u1', all)).toEqual({ status: 'too_few', have: 0, need: 5 });
    known.books.a = facts({ book: 'a', lessonIds: ['a/c/old'] });
    expect(await open.run('u1', all)).toEqual({ status: 'too_few', have: 4, need: 5 });
    for (const week of ['2026-W40', '2026-W41', '2026-W42']) {
      await attempts.recordChallenge('u1', week, 80, ['a'], daysAgo(70));
    }
    expect(await open.run('u1', all)).toEqual({ status: 'too_few', have: 0, need: 5 });
  });

  it('leaves a finished book out when the learner may not review it', async () => {
    const { open, progress, known } = setup();
    progress.done = [{ lessonId: 'a/c/old', completedAt: daysAgo(60) }];
    known.books.a = facts({ book: 'a', lessonIds: ['a/c/old'] });
    expect(await open.run('u1', { canReview: () => false })).toEqual({
      status: 'too_few',
      have: 0,
      need: 5,
    });
  });

  it('serves up to 10 checks from lessons finished in the last 28 days, interleaved', async () => {
    const { open, bank } = setup();
    const view = await open.run('u1', all);
    if (view.status !== 'open') throw new Error(view.status);
    expect(view.week).toBe('2026-W50');
    expect(view.questions).toHaveLength(10);
    expect(view.questions[0]).not.toHaveProperty('answer');
    expect(view.questions[0]).not.toHaveProperty('explain');
    const books = view.questions.map((q) => q.id.split('/')[0]);
    expect(books.slice(0, 10).filter((b) => b === 'b')).toHaveLength(5);
    expect(view.questions.some((q) => q.id.startsWith('a/c/old'))).toBe(false);
    expect(bank.reads.sort()).toEqual(['a', 'b']);
  });

  it('leaves out lessons the learner may not use', async () => {
    const { open } = setup();
    const view = await open.run('u1', { canReview: (id) => !id.startsWith('b/') });
    if (view.status !== 'open') throw new Error(view.status);
    expect(view.questions).toHaveLength(8);
    expect(view.questions.every((q) => q.id.startsWith('a/'))).toBe(true);
  });

  it('asks for more lessons when the pool is under five', async () => {
    const { open, progress } = setup();
    progress.done = [{ lessonId: 'a/c/l1', completedAt: daysAgo(1) }];
    expect(await open.run('u1', all)).toEqual({ status: 'too_few', have: 4, need: 5 });
  });

  it('serves the same set on a reload', async () => {
    const { open } = setup();
    const first = await open.run('u1', all);
    const again = await open.run('u1', all);
    if (first.status !== 'open' || again.status !== 'open') throw new Error('not open');
    expect(again.questions).toEqual(first.questions);
  });

  it('the week follows the learner’s time zone', async () => {
    const { open, clock, learners } = setup();
    clock.at = instant('2026-12-14T03:00:00.000Z');
    learners.zones.set('u1', 'America/New_York');
    expect(((await open.run('u1', all)) as { week: string }).week).toBe('2026-W50');
    learners.zones.set('u1', 'UTC');
    expect(((await open.run('u1', all)) as { week: string }).week).toBe('2026-W51');
  });
});

describe('SubmitChallenge', () => {
  it('scores once a week, records its books and awards 30 XP', async () => {
    const { open, submit, attempts, activity } = setup();
    const view = await open.run('u1', all);
    if (view.status !== 'open') throw new Error(view.status);
    const ids = view.questions.map((q) => q.id);
    const answers = rightAnswers(ids).map((a, i) => (i < 7 ? a : (a + 1) % 3));
    const result = await submit.run('u1', view.token, answers);
    expect(result).toMatchObject({
      status: 'scored',
      week: '2026-W50',
      score: 70,
      books: ['a', 'b'],
    });
    if (result.status !== 'scored') throw new Error(result.status);
    expect(result.results[0]).toEqual({
      id: ids[0],
      correct: true,
      answer: rightAnswers(ids)[0],
      explain: `because ${(ids[0] as string).split('#')[1] as string}`,
    });
    expect((await attempts.challengeScores('u1', 'b')).map((c) => c.score)).toEqual([70]);
    expect([...activity.rows.values()]).toEqual([{ day: '2026-12-12', xp: 30, streak: true }]);
    expect(await submit.run('u1', view.token, rightAnswers(ids))).toEqual({
      status: 'taken',
      score: 70,
    });
    expect(await open.run('u1', all)).toEqual({ status: 'taken', week: '2026-W50', score: 70 });
    expect(activity.writes).toBe(1);
  });

  it('grades the served set even after the pool grows', async () => {
    const { open, submit, progress, bank } = setup();
    progress.done = progress.done.filter((c) => c.lessonId !== 'a/c/l2');
    const view = await open.run('u1', all);
    if (view.status !== 'open') throw new Error(view.status);
    expect(view.questions).toHaveLength(9);
    progress.done = [...progress.done, { lessonId: 'a/c/l2', completedAt: daysAgo(0) }];
    bank.books.a = { ...bank.books.a, 'a/c/l3': quiz('a/c/l3', 3) };
    const result = await submit.run(
      'u1',
      view.token,
      rightAnswers(view.questions.map((q) => q.id)),
    );
    expect(result).toMatchObject({ status: 'scored', score: 100 });
    if (result.status !== 'scored') throw new Error(result.status);
    expect(result.results).toHaveLength(9);
  });

  it('refuses a stale, foreign or malformed submission', async () => {
    const { open, submit, attempts, activity, clock } = setup();
    const view = await open.run('u1', all);
    if (view.status !== 'open') throw new Error(view.status);
    const right = rightAnswers(view.questions.map((q) => q.id));
    const invalid = { status: 'invalid' };
    expect(await submit.run('u2', view.token, right)).toEqual(invalid);
    expect(await submit.run('u1', 'forged', right)).toEqual(invalid);
    expect(await submit.run('u1', 42, right)).toEqual(invalid);
    expect(await submit.run('u1', view.token, right.slice(1))).toEqual(invalid);
    expect(await submit.run('u1', view.token, 'all')).toEqual(invalid);
    expect(await submit.run('u1', view.token, [9, ...right.slice(1)])).toEqual(invalid);
    expect(await submit.run('u1', view.token, ['x', ...right.slice(1)])).toEqual(invalid);
    expect(await submit.run('u1', view.token, [0.5, ...right.slice(1)])).toEqual(invalid);
    clock.at = instant('2026-12-14T12:00:00.000Z');
    expect(await submit.run('u1', view.token, right)).toEqual(invalid);
    expect(attempts.challenges.size).toBe(0);
    expect(activity.writes).toBe(0);
  });

  it('refuses a set whose questions left the bank', async () => {
    const { open, submit, bank } = setup();
    const view = await open.run('u1', all);
    if (view.status !== 'open') throw new Error(view.status);
    bank.books.b = {};
    expect(
      await submit.run('u1', view.token, rightAnswers(view.questions.map((q) => q.id))),
    ).toEqual({
      status: 'invalid',
    });
  });

  it('never fails because XP could not be written', async () => {
    const { open, submit, activity, errors } = setup();
    activity.add = () => Promise.reject(new Error('D1 down'));
    const view = await open.run('u1', all);
    if (view.status !== 'open') throw new Error(view.status);
    const result = await submit.run(
      'u1',
      view.token,
      rightAnswers(view.questions.map((q) => q.id)),
    );
    expect(result.status).toBe('scored');
    expect(errors).toHaveLength(1);
  });
});
