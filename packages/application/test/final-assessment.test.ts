import { describe, expect, it } from 'vitest';
import { instant, type Completion } from '@arcadia/domain';
import { EarnXp, OpenFinal, SubmitFinal, type ProgressStoreInterface } from '../src';
import { FakeClock, MemoryActivity, MemoryLearners } from './habit.test';
import {
  MemoryAttempts,
  MemoryExamBank,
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

const T = '2026-12-12T12:00:00.000Z';
const at = (h: number) => instant(new Date(Date.parse(T) + h * 3_600_000).toISOString());

const setup = () => {
  const clock = new FakeClock(at(0));
  const learners = new MemoryLearners();
  const activity = new MemoryActivity();
  const progress = new Progress([
    { lessonId: 'b/c/l1', completedAt: at(-48) },
    { lessonId: 'b/c/l2', completedAt: at(-24) },
  ]);
  const attempts = new MemoryAttempts();
  ['2026-W48', '2026-W49', '2026-W50'].forEach((week, i) => {
    void attempts.recordChallenge('u1', week, 80, ['b', 'big'], at(-24 * 7 * (3 - i)));
  });
  const bank = new MemoryExamBank({
    b: [...quiz('b/c/l1', 2, '#e'), ...quiz('b/c/l2', 2, '#e')],
    big: quiz('big/c/l', 45, '#e'),
  });
  const signed = new MemorySignedSet();
  const known = new MemoryFacts({
    b: facts(),
    big: facts({ book: 'big', lessonIds: [] }),
    empty: facts({ book: 'empty', lessonIds: [] }),
  });
  const open = new OpenFinal(known, progress, attempts, bank, signed, clock);
  const errors: unknown[] = [];
  const submit = new SubmitFinal(
    bank,
    attempts,
    signed,
    clock,
    new EarnXp(activity, learners, clock),
    (e) => errors.push(e),
  );
  return { clock, progress, attempts, activity, open, submit, errors, bank, known };
};

const right = (ids: readonly string[]) => ids.map((id) => Number(id.split('#e')[1]) % 3);

const opened = async (open: OpenFinal, book = 'b') => {
  const view = await open.run('u1', book);
  if (view.status !== 'open') throw new Error(view.status);
  return view;
};

describe('OpenFinal', () => {
  it('asks for 3 challenges when none was taken', async () => {
    const { open, attempts } = setup();
    attempts.challenges.clear();
    expect(await open.run('u1', 'b')).toEqual({
      status: 'locked',
      lessonsLeft: 0,
      challengesLeft: 3,
    });
  });

  it('opens no sooner than 14 days after the first counted challenge', async () => {
    const { open, attempts } = setup();
    attempts.challenges.clear();
    ['2026-W49', '2026-W50', '2026-W51'].forEach((week, i) => {
      void attempts.recordChallenge('u1', week, 80, ['b'], at(-24 * (13 - i)));
    });
    expect(await open.run('u1', 'b')).toEqual({
      status: 'locked',
      lessonsLeft: 0,
      challengesLeft: 0,
      opensAt: at(24),
    });
  });

  it('is locked until every lesson and 3 challenges', async () => {
    const { open, progress, attempts } = setup();
    progress.done = progress.done.slice(1);
    attempts.challenges.delete('u1|2026-W50');
    expect(await open.run('u1', 'b')).toEqual({
      status: 'locked',
      lessonsLeft: 1,
      challengesLeft: 1,
    });
  });

  it('serves the book’s items, at most 40, without answers', async () => {
    const { open } = setup();
    const small = await opened(open);
    expect(small.items).toHaveLength(4);
    expect(small.best).toBeNull();
    expect(small.items[0]).not.toHaveProperty('answer');
    const big = await opened(open, 'big');
    expect(big.items).toHaveLength(40);
  });

  it('is not found without a course or exam items', async () => {
    const { open } = setup();
    expect(await open.run('u1', 'nope')).toEqual({ status: 'not_found' });
    expect(await open.run('u1', 'empty')).toEqual({ status: 'not_found' });
  });
});

describe('SubmitFinal', () => {
  it('keeps the best score, waits a day between attempts and awards 100 XP once', async () => {
    const { open, submit, clock, activity } = setup();
    const first = await opened(open);
    const ids = first.items.map((i) => i.id);
    const answers60 = right(ids).map((a, i) => (i < 2 ? a : (a + 1) % 3));
    expect(await submit.run('u1', 'b', first.token, answers60)).toMatchObject({
      status: 'scored',
      score: 50,
      best: 50,
    });
    expect(await open.run('u1', 'b')).toEqual({ status: 'wait', until: at(24), best: 50 });

    clock.at = at(25);
    const second = await opened(open);
    expect(second.best).toBe(50);
    expect(
      await submit.run('u1', 'b', second.token, right(second.items.map((i) => i.id))),
    ).toMatchObject({ status: 'scored', score: 100, best: 100 });

    clock.at = at(50);
    const third = await opened(open);
    const wrong = right(third.items.map((i) => i.id)).map((a) => (a + 1) % 3);
    expect(await submit.run('u1', 'b', third.token, wrong)).toMatchObject({ score: 0, best: 100 });
    expect([...activity.rows.values()].reduce((n, r) => n + r.xp, 0)).toBe(100);
  });

  it('returns the score and counts, never the answers', async () => {
    const { open, submit } = setup();
    const view = await opened(open);
    const answers = right(view.items.map((i) => i.id)).map((a, i) => (i < 3 ? a : (a + 1) % 3));
    expect(await submit.run('u1', 'b', view.token, answers)).toEqual({
      status: 'scored',
      score: 75,
      best: 75,
      correct: 3,
      asked: 4,
    });
  });

  it('a second submission inside 24 hours is refused', async () => {
    const { open, submit, attempts } = setup();
    const view = await opened(open);
    const answers = right(view.items.map((i) => i.id));
    await submit.run('u1', 'b', view.token, answers);
    expect(await submit.run('u1', 'b', view.token, answers)).toEqual({
      status: 'wait',
      until: at(24),
    });
    expect(attempts.finals.get('u1|b')?.attempts).toBe(1);
  });

  it('answers wait, not an error, when another tab records first', async () => {
    const { open, submit, attempts } = setup();
    const view = await opened(open);
    // The other tab's attempt lands between this one's read and its write.
    const read = attempts.final.bind(attempts);
    let calls = 0;
    attempts.final = (userId: string, book: string) => {
      calls += 1;
      if (calls === 1) {
        void attempts.recordFinal(userId, book, 40, at(0), at(-24));
        return Promise.resolve(null);
      }
      return read(userId, book);
    };
    const answers = right(view.items.map((i) => i.id));
    expect(await submit.run('u1', 'b', view.token, answers)).toEqual({
      status: 'wait',
      until: at(24),
    });
  });

  it('refuses a token for another book, a forged token and bad answers', async () => {
    const { open, submit, attempts } = setup();
    const view = await opened(open);
    const answers = right(view.items.map((i) => i.id));
    const invalid = { status: 'invalid' };
    expect(await submit.run('u1', 'big', view.token, answers)).toEqual(invalid);
    expect(await submit.run('u1', 'b', 'forged', answers)).toEqual(invalid);
    expect(await submit.run('u1', 'b', null, answers)).toEqual(invalid);
    expect(await submit.run('u1', 'b', view.token, answers.slice(1))).toEqual(invalid);
    expect(attempts.finals.size).toBe(0);
  });

  it('refuses a set whose items left the bank', async () => {
    const { open, submit, bank } = setup();
    const view = await opened(open);
    bank.books.b = [];
    expect(await submit.run('u1', 'b', view.token, right(view.items.map((i) => i.id)))).toEqual({
      status: 'invalid',
    });
  });

  it('never fails because XP could not be written', async () => {
    const { open, submit, activity, errors } = setup();
    activity.add = () => Promise.reject(new Error('D1 down'));
    const view = await opened(open);
    const result = await submit.run('u1', 'b', view.token, right(view.items.map((i) => i.id)));
    expect(result.status).toBe('scored');
    expect(errors).toHaveLength(1);
  });
});
