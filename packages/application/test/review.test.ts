import { describe, expect, it } from 'vitest';
import { instant, type Completion, type Instant, type ReviewRating } from '@arcadia/domain';
import {
  BuildReviewSession,
  EarnXp,
  DAILY_REVIEWS,
  MAX_RATINGS,
  RateCards,
  REVIEW_DUE,
  REVIEW_NEW,
  cardBankKey,
  type Card,
  type CardBankInterface,
  type CardStateStoreInterface,
  type ProgressStoreInterface,
  type ReviewAccess,
  type ReviewSchedulerInterface,
  type StoredCard,
} from '../src';
import { FakeClock, MemoryActivity, MemoryLearners } from './habit.test';
import type { IsoDate } from '@arcadia/domain';

const cards = (lessonId: string, n: number): Card[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${lessonId}#${String(i).padStart(8, '0')}`,
    front: `F ${lessonId} ${String(i)}`,
    back: 'B',
  }));

class Bank implements CardBankInterface {
  reads: string[] = [];
  constructor(private readonly books: Record<string, Record<string, Card[]>>) {}
  book(slug: string) {
    this.reads.push(slug);
    return Promise.resolve(this.books[slug] ?? {});
  }
}

class States implements CardStateStoreInterface {
  rows = new Map<string, StoredCard>();
  saves = 0;
  gets = 0;
  due(_userId: string, now: Instant, limit: number) {
    return Promise.resolve(
      [...this.rows.values()]
        .filter((c) => c.due <= now)
        .sort((a, b) => a.due.localeCompare(b.due))
        .slice(0, limit),
    );
  }
  knownCalls: string[] = [];
  forgotten: string[] = [];
  known(_userId: string, bookSlug: string) {
    this.knownCalls.push(bookSlug);
    return Promise.resolve(
      new Set([...this.rows.keys()].filter((id) => id.startsWith(`${bookSlug}/`))),
    );
  }
  forget(_userId: string, ids: readonly string[]) {
    for (const id of ids) {
      this.rows.delete(id);
      this.forgotten.push(id);
    }
    return Promise.resolve();
  }
  get(_userId: string, ids: readonly string[]) {
    this.gets += 1;
    return Promise.resolve(
      new Map(
        ids.flatMap((id) => (this.rows.has(id) ? [[id, this.rows.get(id) as StoredCard]] : [])),
      ),
    );
  }
  save(_userId: string, list: readonly StoredCard[]) {
    this.saves += 1;
    for (const c of list) this.rows.set(c.cardId, c);
    return Promise.resolve();
  }
}

class Progress implements ProgressStoreInterface {
  constructor(private readonly done: Completion[]) {}
  list() {
    return Promise.resolve(this.done);
  }
  add() {
    return Promise.resolve([]);
  }
}

const finished = (...ids: string[]): Completion[] =>
  ids.map((lessonId, i) => ({
    lessonId,
    completedAt: instant(new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString()),
  }));

const everything: ReviewAccess = { canReview: () => true };
const freeOnly: ReviewAccess = { canReview: (id) => id.startsWith('b/free/') };
const clock = () => new FakeClock(instant('2026-12-12T12:00:00Z'));

class Scheduler implements ReviewSchedulerInterface {
  calls: { previous: string | null; rating: ReviewRating }[] = [];
  next(previous: string | null, rating: ReviewRating, at: Instant) {
    if (previous === 'bad') return Promise.reject(new Error('unreadable FSRS state'));
    this.calls.push({ previous, rating });
    return Promise.resolve({
      due: instant(new Date(Date.parse(at) + rating * 86_400_000).toISOString()),
      fsrs: `r${String(rating)}`,
    });
  }
}

const stored = (cardId: string, due: string): StoredCard => ({
  cardId,
  due: instant(due),
  fsrs: 's',
});

describe('BuildReviewSession', () => {
  it('serves due cards first (oldest due), then up to 5 new cards in completion order', async () => {
    const bank = new Bank({
      b: { 'b/c/one': cards('b/c/one', 3), 'b/c/two': cards('b/c/two', 6) },
    });
    const states = new States();
    states.rows.set('b/c/one#00000001', stored('b/c/one#00000001', '2026-12-10T00:00:00Z'));
    states.rows.set('b/c/one#00000000', stored('b/c/one#00000000', '2026-12-11T00:00:00Z'));
    states.rows.set('b/c/one#00000002', stored('b/c/one#00000002', '2026-12-30T00:00:00Z'));
    const session = await new BuildReviewSession(
      bank,
      states,
      new Progress(finished('b/c/one', 'b/c/two', 'b/c/three')),
      clock(),
    ).run('u', everything);
    expect(session.map((c) => [c.id, c.isNew])).toEqual([
      ['b/c/one#00000001', false],
      ['b/c/one#00000000', false],
      ...cards('b/c/two', 5).map((c) => [c.id, true]),
    ]);
    expect(session[0]).toMatchObject({ lessonId: 'b/c/one', front: 'F b/c/one 1', back: 'B' });
    expect(bank.reads).toEqual(['b']);
    expect(REVIEW_NEW).toBe(5);
  });

  it('caps due cards at 20', async () => {
    const states = new States();
    for (const c of cards('b/c/one', 30))
      states.rows.set(c.id, stored(c.id, '2026-12-01T00:00:00Z'));
    const session = await new BuildReviewSession(
      new Bank({ b: { 'b/c/one': cards('b/c/one', 30) } }),
      states,
      new Progress(finished('b/c/one')),
      clock(),
    ).run('u', everything);
    expect(REVIEW_DUE).toBe(20);
    expect(session.filter((c) => !c.isNew)).toHaveLength(20);
  });

  it('skips a due card that is no longer in the bank', async () => {
    const states = new States();
    states.rows.set('b/c/one#deadbeef', stored('b/c/one#deadbeef', '2026-12-01T00:00:00Z'));
    const session = await new BuildReviewSession(
      new Bank({ b: { 'b/c/one': cards('b/c/one', 1) } }),
      states,
      new Progress(finished('b/c/one')),
      clock(),
    ).run('u', everything);
    expect(session.map((c) => c.id)).toEqual(['b/c/one#00000000']);
  });

  it('leaves premium cards out without Pro and keeps their state for when Pro returns', async () => {
    const bank = new Bank({
      b: { 'b/free/a': cards('b/free/a', 1), 'b/paid/a': cards('b/paid/a', 1) },
    });
    const states = new States();
    states.rows.set('b/paid/a#00000000', stored('b/paid/a#00000000', '2026-12-01T00:00:00Z'));
    const build = new BuildReviewSession(
      bank,
      states,
      new Progress(finished('b/free/a', 'b/paid/a')),
      clock(),
    );
    expect((await build.run('u', freeOnly)).map((c) => c.id)).toEqual(['b/free/a#00000000']);
    expect(states.rows.has('b/paid/a#00000000')).toBe(true);
    expect((await build.run('u', everything)).map((c) => c.id)).toEqual([
      'b/paid/a#00000000',
      'b/free/a#00000000',
    ]);
  });

  it('is empty for a learner who has finished nothing, or only lessons without cards', async () => {
    for (const done of [[], finished('b/c/gone')]) {
      const session = await new BuildReviewSession(
        new Bank({}),
        new States(),
        new Progress(done),
        clock(),
      ).run('u', everything);
      expect(session).toEqual([]);
    }
  });

  it('finds new cards with one state lookup per book, however many lessons are finished', async () => {
    const states = new States();
    const lessons = Array.from({ length: 60 }, (_, i) => `b/c/l${String(i)}`);
    const book: Record<string, Card[]> = {};
    for (const id of lessons) {
      book[id] = cards(id, 2);
      for (const c of book[id]) states.rows.set(c.id, stored(c.id, '2027-01-01T00:00:00Z'));
    }
    book['b/c/fresh'] = cards('b/c/fresh', 6);
    const session = await new BuildReviewSession(
      new Bank({ b: book, c: { 'c/d/one': cards('c/d/one', 1) } }),
      states,
      new Progress([...finished(...lessons), ...finished('b/c/fresh', 'c/d/one')]),
      clock(),
    ).run('u', everything);
    expect(session.map((c) => c.id)).toEqual(cards('b/c/fresh', 5).map((c) => c.id));
    expect(states.knownCalls).toEqual(['b']);
    expect(states.gets).toBe(0);
  });

  it('looks past due cards the learner may not review to the ones they may', async () => {
    const states = new States();
    const paid = cards('b/paid/a', 100);
    for (const c of paid) states.rows.set(c.id, stored(c.id, '2026-11-01T00:00:00Z'));
    states.rows.set('b/free/a#00000000', stored('b/free/a#00000000', '2026-12-10T00:00:00Z'));
    const session = await new BuildReviewSession(
      new Bank({ b: { 'b/paid/a': paid, 'b/free/a': cards('b/free/a', 1) } }),
      states,
      new Progress([]),
      clock(),
    ).run('u', freeOnly);
    expect(session.map((c) => c.id)).toEqual(['b/free/a#00000000']);
    expect(states.rows.size).toBe(101);
  });

  it('forgets the state of a card its book no longer has, never when the bank is missing', async () => {
    const states = new States();
    states.rows.set('b/c/one#deadbeef', stored('b/c/one#deadbeef', '2026-12-01T00:00:00Z'));
    states.rows.set('x/y/z#00000000', stored('x/y/z#00000000', '2026-12-01T00:00:00Z'));
    await new BuildReviewSession(
      new Bank({ b: { 'b/c/one': cards('b/c/one', 1) } }),
      states,
      new Progress([]),
      clock(),
    ).run('u', everything);
    expect(states.forgotten).toEqual(['b/c/one#deadbeef']);
    expect(states.rows.has('x/y/z#00000000')).toBe(true);
  });
});

describe('RateCards', () => {
  const setup = () => {
    const bank = new Bank({
      b: { 'b/free/a': cards('b/free/a', 3), 'b/paid/a': cards('b/paid/a', 1) },
    });
    const states = new States();
    states.rows.set('b/free/a#00000000', stored('b/free/a#00000000', '2026-12-01T00:00:00Z'));
    const scheduler = new Scheduler();
    const activity = new MemoryActivity();
    const earn = new EarnXp(activity, new MemoryLearners(), clock());
    const errors: unknown[] = [];
    const progress = new Progress(finished('b/free/a', 'b/paid/a'));
    const rate = new RateCards(bank, states, scheduler, earn, clock(), progress, (e) =>
      errors.push(e),
    );
    return { bank, states, scheduler, activity, earn, progress, errors, rate };
  };

  it('schedules valid ratings in one save and earns a point a card', async () => {
    const { states, scheduler, activity, rate } = setup();
    const result = await rate.run('u', freeOnly, {
      ratings: [
        { cardId: 'b/free/a#00000000', rating: 1 },
        { cardId: 'b/free/a#00000001', rating: 4 },
      ],
    });
    expect(result).toEqual({ reviewed: 2, xp: 2 });
    expect(scheduler.calls).toEqual([
      { previous: 's', rating: 1 },
      { previous: null, rating: 4 },
    ]);
    expect(states.saves).toBe(1);
    expect(states.rows.get('b/free/a#00000001')?.fsrs).toBe('r4');
    expect((await activity.days('u'))[0]).toMatchObject({ xp: 2, streak: true });
  });

  it('drops duplicates, bad ratings, unknown and locked cards, and anything past 25', async () => {
    const { scheduler, rate } = setup();
    const result = await rate.run('u', freeOnly, {
      ratings: [
        { cardId: 'b/free/a#00000002', rating: 3 },
        { cardId: 'b/free/a#00000002', rating: 1 },
        { cardId: 'b/free/a#00000001', rating: 0 },
        { cardId: 'b/free/a#00000001', rating: 5 },
        { cardId: 'b/free/a#deadbeef', rating: 3 },
        { cardId: 'b/paid/a#00000000', rating: 3 },
        { cardId: 42, rating: 3 },
        'junk',
      ],
    });
    expect(result).toEqual({ reviewed: 1, xp: 1 });
    expect(scheduler.calls).toEqual([{ previous: null, rating: 3 }]);
    const flood = Array.from({ length: 40 }, () => ({ cardId: 'b/free/a#00000000', rating: 3 }));
    expect(MAX_RATINGS).toBe(25);
    expect((await rate.run('u', everything, { ratings: flood })).reviewed).toBe(1);
    const many = cards('b/c/many', 30);
    const big = new RateCards(
      new Bank({ b: { 'b/c/many': many } }),
      new States(),
      new Scheduler(),
      new EarnXp(new MemoryActivity(), new MemoryLearners(), clock()),
      clock(),
      new Progress(finished('b/c/many')),
      () => undefined,
    );
    const thirty = many.map((c) => ({ cardId: c.id, rating: 3 }));
    expect((await big.run('u', everything, { ratings: thirty })).reviewed).toBe(25);
  });

  it('refuses a card that is not due yet, and a new card from a lesson not yet finished', async () => {
    const { states, rate } = setup();
    states.rows.set('b/free/a#00000001', stored('b/free/a#00000001', '2026-12-30T00:00:00Z'));
    const unfinished = new RateCards(
      new Bank({ b: { 'b/free/b': cards('b/free/b', 1) } }),
      new States(),
      new Scheduler(),
      new EarnXp(new MemoryActivity(), new MemoryLearners(), clock()),
      clock(),
      new Progress([]),
      () => undefined,
    );
    expect(
      await rate.run('u', everything, { ratings: [{ cardId: 'b/free/a#00000001', rating: 3 }] }),
    ).toEqual({ reviewed: 0, xp: 0 });
    expect(
      await unfinished.run('u', everything, {
        ratings: [{ cardId: 'b/free/b#00000000', rating: 3 }],
      }),
    ).toEqual({ reviewed: 0, xp: 0 });
    expect(states.saves).toBe(0);
  });

  it('stops at the daily limit of reviewed cards', async () => {
    const { activity, rate } = setup();
    expect(DAILY_REVIEWS).toBe(200);
    await activity.add('u', '2026-12-12' as IsoDate, 0, true, DAILY_REVIEWS - 1);
    const both = {
      ratings: [
        { cardId: 'b/free/a#00000000', rating: 3 },
        { cardId: 'b/free/a#00000001', rating: 3 },
      ],
    };
    expect((await rate.run('u', everything, both)).reviewed).toBe(1);
    expect((await rate.run('u', everything, both)).reviewed).toBe(0);
  });

  it('keeps the ratings when XP cannot be added, and reports it', async () => {
    const { bank, states, scheduler, progress } = setup();
    class Broken extends MemoryActivity {
      override add(): Promise<void> {
        return Promise.reject(new Error('D1 down'));
      }
    }
    const errors: unknown[] = [];
    const rate = new RateCards(
      bank,
      states,
      scheduler,
      new EarnXp(new Broken(), new MemoryLearners(), clock()),
      clock(),
      progress,
      (e) => errors.push(e),
    );
    const result = await rate.run('u', everything, {
      ratings: [{ cardId: 'b/free/a#00000000', rating: 3 }],
    });
    expect(result).toEqual({ reviewed: 1, xp: 0 });
    expect(states.saves).toBe(1);
    expect(errors).toHaveLength(1);
  });

  it('skips a card whose stored state cannot be read, and saves the others', async () => {
    const { states, errors, rate } = setup();
    states.rows.set('b/free/a#00000000', {
      cardId: 'b/free/a#00000000',
      due: instant('2026-12-01T00:00:00Z'),
      fsrs: 'bad',
    });
    const result = await rate.run('u', everything, {
      ratings: [
        { cardId: 'b/free/a#00000000', rating: 3 },
        { cardId: 'b/free/a#00000001', rating: 3 },
      ],
    });
    expect(result).toEqual({ reviewed: 1, xp: 1 });
    expect(states.rows.get('b/free/a#00000000')?.fsrs).toBe('bad');
    expect(errors).toHaveLength(1);
  });

  it('writes nothing for a body that is not a list of ratings', async () => {
    const { states, activity, rate } = setup();
    for (const body of [undefined, null, 'x', { ratings: 'x' }, { ratings: [] }]) {
      expect(await rate.run('u', everything, body)).toEqual({ reviewed: 0, xp: 0 });
    }
    expect(states.saves).toBe(0);
    expect(activity.writes).toBe(0);
  });
});

describe('cardBankKey', () => {
  it('names one private file per book', () => {
    expect(cardBankKey('sample-book')).toBe('cards/sample-book.json');
  });
});
