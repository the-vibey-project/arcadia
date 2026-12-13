import { describe, expect, it } from 'vitest';
import {
  instant,
  isoDate,
  type Entitlement,
  type Instant,
  type LessonPractice,
} from '@arcadia/domain';
import { GradeCheck, practiceKeyOf, practiceKeyPath } from '../src/practice';
import type {
  CheckAttemptsInterface,
  PracticeKey,
  PracticeKeysInterface,
} from '../src/interfaces/practice-ports.interface';

const practice: LessonPractice = {
  lessonId: 'b/c/l',
  reviewed: true,
  summary: 'A short summary.',
  checks: [{ prompt: 'Q?', choices: ['A', 'B'], answer: 1, explain: 'Because B.' }],
  cards: [{ front: 'Grace is…', back: 'a gift', quote: 'Grace is a gift.' }],
  exam: [{ prompt: 'Earned?', choices: ['Yes', 'No'], answer: 1, explain: 'Never.', quote: 'x' }],
};

describe('practice keys', () => {
  it("puts a lesson's key in the private bucket's keys folder", () => {
    expect(practiceKeyPath('b/c/l')).toBe('keys/b/c/l.json');
  });

  it('keeps answers, explanations, cards and exam items, and drops every quote', () => {
    expect(practiceKeyOf(practice)).toEqual({
      lessonId: 'b/c/l',
      checks: [{ answer: 1, explain: 'Because B.' }],
      cards: [{ front: 'Grace is…', back: 'a gift' }],
      exam: [{ prompt: 'Earned?', choices: ['Yes', 'No'], answer: 1, explain: 'Never.' }],
    });
  });
});

const FREE_ID = 'b/intro/start';
const PAID_ID = 'b/deep/later';
const key = (lessonId: string): PracticeKey => ({
  lessonId,
  checks: [
    { answer: 1, explain: 'Because B.' },
    { answer: 0, explain: 'Because A.' },
  ],
  cards: [],
  exam: [],
});

class FakeKeys implements PracticeKeysInterface {
  readonly opened: string[] = [];
  async open(lessonId: string): Promise<PracticeKey | null> {
    this.opened.push(lessonId);
    return Promise.resolve([FREE_ID, PAID_ID].includes(lessonId) ? key(lessonId) : null);
  }
}

class FakeAttempts implements CheckAttemptsInterface {
  readonly rows = new Map<string, { correct: boolean; at: Instant }>();
  async recordFirst(userId: string, checkId: string, correct: boolean, at: Instant) {
    const row = `${userId} ${checkId}`;
    if (this.rows.has(row)) return Promise.resolve(false);
    this.rows.set(row, { correct, at });
    return Promise.resolve(true);
  }
}

const NOW = instant('2026-12-11T12:00:00.000Z');
const clock = { today: () => isoDate('2026-12-11'), now: () => NOW };
const PRO: Entitlement = { plan: 'pro_monthly', activeThrough: isoDate('2027-01-11') };

function setup(entitlement: Entitlement | null = null) {
  const keys = new FakeKeys();
  const attempts = new FakeAttempts();
  const reads: string[] = [];
  const store = {
    entitlement: async (userId: string) => {
      reads.push(userId);
      return Promise.resolve(entitlement);
    },
  };
  return { keys, attempts, reads, grade: new GradeCheck(keys, attempts, store, clock) };
}

describe('GradeCheck', () => {
  it('grades a free check for a guest without recording', async () => {
    const { grade, attempts, reads } = setup();
    expect(
      await grade.execute({ lessonId: FREE_ID, index: 0, choice: 1, free: true, userId: null }),
    ).toEqual({
      status: 'graded',
      correct: true,
      answer: 1,
      explain: 'Because B.',
      firstAttempt: false,
    });
    expect(attempts.rows.size).toBe(0);
    expect(reads).toEqual([]);
  });

  it("records a signed-in learner's first attempt", async () => {
    const { grade, attempts, reads } = setup();
    const result = await grade.execute({
      lessonId: FREE_ID,
      index: 1,
      choice: 2,
      free: true,
      userId: 'u1',
    });
    expect(result).toMatchObject({
      status: 'graded',
      correct: false,
      answer: 0,
      firstAttempt: true,
    });
    expect(attempts.rows.get(`u1 ${FREE_ID}#1`)).toEqual({ correct: false, at: NOW });
    expect(reads).toEqual([]);
  });

  it('keeps the first attempt', async () => {
    const { grade, attempts } = setup();
    const input = { lessonId: FREE_ID, index: 0, free: true, userId: 'u1' };
    await grade.execute({ ...input, choice: 0 });
    const again = await grade.execute({ ...input, choice: 1 });
    expect(again).toMatchObject({ status: 'graded', correct: true, firstAttempt: false });
    expect(attempts.rows.get(`u1 ${FREE_ID}#0`)).toEqual({ correct: false, at: NOW });
  });

  it('locks a premium check for a free learner without reading the key', async () => {
    const { grade, keys } = setup({ plan: 'free', activeThrough: null });
    expect(
      await grade.execute({ lessonId: PAID_ID, index: 0, choice: 1, free: false, userId: 'u1' }),
    ).toEqual({ status: 'locked' });
    expect(keys.opened).toEqual([]);
  });

  it('locks a premium check for a guest without reading anything', async () => {
    const { grade, keys, reads } = setup(PRO);
    expect(
      await grade.execute({ lessonId: PAID_ID, index: 0, choice: 1, free: false, userId: null }),
    ).toEqual({ status: 'locked' });
    expect(keys.opened).toEqual([]);
    expect(reads).toEqual([]);
  });

  it('grades a premium check for Pro', async () => {
    const { grade, attempts } = setup(PRO);
    expect(
      await grade.execute({ lessonId: PAID_ID, index: 0, choice: 1, free: false, userId: 'u1' }),
    ).toMatchObject({ status: 'graded', correct: true, firstAttempt: true });
    expect(attempts.rows.size).toBe(1);
  });

  it('is not found for a malformed lesson id', async () => {
    const { grade, keys } = setup(PRO);
    for (const lessonId of ['../keys/x', 'b/intro', 'B/intro/start']) {
      expect(
        await grade.execute({ lessonId, index: 0, choice: 0, free: true, userId: 'u1' }),
      ).toEqual({ status: 'not_found' });
    }
    expect(keys.opened).toEqual([]);
  });

  it('is not found for an index past the checks', async () => {
    const { grade, attempts } = setup();
    expect(
      await grade.execute({ lessonId: FREE_ID, index: 2, choice: 0, free: true, userId: 'u1' }),
    ).toEqual({ status: 'not_found' });
    expect(attempts.rows.size).toBe(0);
  });

  it('is not found when the lesson has no key', async () => {
    const { grade } = setup();
    expect(
      await grade.execute({
        lessonId: 'b/intro/other',
        index: 0,
        choice: 0,
        free: true,
        userId: null,
      }),
    ).toEqual({ status: 'not_found' });
  });

  it('still grades when the attempt cannot be stored, and reports why', async () => {
    const reported: unknown[] = [];
    const attempts = {
      recordFirst: async () => Promise.reject(new Error('D1 daily limit')),
    };
    const store = { entitlement: async () => Promise.resolve(null) };
    const grade = new GradeCheck(new FakeKeys(), attempts, store, clock, undefined, (e) => {
      reported.push(e);
    });
    expect(
      await grade.execute({ lessonId: FREE_ID, index: 0, choice: 1, free: true, userId: 'u1' }),
    ).toMatchObject({ status: 'graded', correct: true, firstAttempt: false });
    expect(reported).toEqual([new Error('D1 daily limit')]);
    const quiet = new GradeCheck(new FakeKeys(), attempts, store, clock);
    expect(
      await quiet.execute({ lessonId: FREE_ID, index: 0, choice: 1, free: true, userId: 'u1' }),
    ).toMatchObject({ status: 'graded', firstAttempt: false });
  });

  it('is unavailable when the key or the entitlement cannot be read', async () => {
    const broken = { open: async () => Promise.reject(new Error('R2 down')) };
    const store = { entitlement: async () => Promise.reject(new Error('D1 down')) };
    const grade = new GradeCheck(broken, new FakeAttempts(), store, clock);
    expect(
      await grade.execute({ lessonId: FREE_ID, index: 0, choice: 1, free: true, userId: null }),
    ).toEqual({ status: 'unavailable' });
    expect(
      await grade.execute({ lessonId: PAID_ID, index: 0, choice: 1, free: false, userId: 'u1' }),
    ).toEqual({ status: 'unavailable' });
  });
});
