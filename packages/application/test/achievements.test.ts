import { describe, expect, it } from 'vitest';
import { addDays, type Completion, type IsoDate, type Instant } from '@arcadia/domain';
import {
  DescribeAchievements,
  type AchievementCountsInterface,
  type ChapterIndexInterface,
  type ProgressStoreInterface,
} from '../src';
import { MemoryActivity } from './habit.test';

class Progress implements ProgressStoreInterface {
  constructor(public done: Completion[]) {}
  list() {
    return Promise.resolve(this.done);
  }
  add() {
    return Promise.resolve([]);
  }
}

class Counts implements AchievementCountsInterface {
  constructor(public value = { assignments: 0, challenges: 0, certificates: 0 }) {}
  counts() {
    return Promise.resolve(this.value);
  }
}

const chapters: ChapterIndexInterface = {
  chapters: () => [
    { book: 'b', lessonIds: ['b/c1/l1', 'b/c1/l2'] },
    { book: 'b', lessonIds: ['b/c2/l3', 'b/c2/l4'] },
    { book: 'empty', lessonIds: [] },
  ],
};

const done = (...ids: string[]) =>
  ids.map((lessonId) => ({ lessonId, completedAt: '2026-12-01T00:00:00.000Z' as Instant }));

const setup = (lessons: string[]) => {
  const activity = new MemoryActivity();
  const counts = new Counts();
  const describe = new DescribeAchievements(
    new Progress(done(...lessons)),
    activity,
    counts,
    chapters,
  );
  return { activity, counts, describe };
};

const earned = async (d: DescribeAchievements) =>
  (await d.run('u1')).filter((a) => a.earned).map((a) => a.id);

describe('DescribeAchievements', () => {
  it('lists all twelve, in order, with what the learner has earned', async () => {
    const { activity, counts, describe: d } = setup(['b/c1/l1', 'b/c1/l2']);
    for (let i = 0; i < 7; i += 1) {
      await activity.add('u1', addDays('2026-12-01' as IsoDate, i), 10, true, i === 0 ? 40 : 10);
    }
    counts.value = { assignments: 1, challenges: 1, certificates: 1 };
    const all = await d.run('u1');
    expect(all).toHaveLength(12);
    expect(all[0]).toEqual({
      id: 'first-lesson',
      title: 'First steps',
      description: 'Finish a lesson.',
      earned: true,
    });
    expect(await earned(d)).toEqual([
      'first-lesson',
      'first-chapter',
      'first-assignment',
      'first-challenge',
      'streak-7',
      'reviews-100',
      'first-certificate',
    ]);
  });

  it('finishes a book only with every chapter, and never counts an empty chapter', async () => {
    expect(await earned(setup(['b/c1/l1', 'b/c1/l2', 'b/c2/l3', 'b/c2/l4']).describe)).toEqual([
      'first-lesson',
      'first-chapter',
      'first-book',
    ]);
    expect(await earned(setup([]).describe)).toEqual([]);
  });

  it('counts a lesson in no chapter toward lessons only', async () => {
    expect(await earned(setup(['x/y/z']).describe)).toEqual(['first-lesson']);
  });

  it('counts reviews on any day, but a streak only from days that count', async () => {
    const { activity, describe: d } = setup([]);
    for (let i = 0; i < 7; i += 1) {
      await activity.add('u1', addDays('2026-12-01' as IsoDate, i), 1, false, 20);
    }
    expect(await earned(d)).toEqual(['reviews-100']);
  });
});
