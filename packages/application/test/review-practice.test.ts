import { describe, expect, it } from 'vitest';
import { PracticePolicy, type LessonPractice } from '@arcadia/domain';
import {
  ReviewPractice,
  type EnrichCacheInterface,
  type PracticeDraft,
  type LessonSourceInterface,
  type LessonText,
  type PracticeStoreInterface,
} from '../src';

const lessons: LessonText[] = [
  { lessonId: 'b/a', title: 'A', body: 'Grace comes first. Faith answers grace.' },
  { lessonId: 'b/b', title: 'B', body: 'Love follows faith.' },
  { lessonId: 'b/c', title: 'C', body: 'Hope endures.' },
];

const entry = (
  lessonId: string,
  reviewed = false,
  quote = 'Grace comes first.',
): LessonPractice => ({
  lessonId,
  reviewed,
  summary: 'A recap.',
  checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 0, explain: 'A.' }],
  cards: [{ front: 'F', back: 'B', quote }],
  exam: [
    {
      prompt: 'Why?',
      choices: ['A', 'B'],
      answer: 1,
      explain: 'B.',
      quote: 'Faith answers grace.',
    },
  ],
});

class FakeStore implements PracticeStoreInterface {
  entries = new Map<string, LessonPractice>();
  writes = 0;
  load(): Promise<LessonPractice[]> {
    return Promise.resolve([...this.entries.values()]);
  }
  addDrafts(): Promise<void> {
    return Promise.reject(new Error('not used'));
  }
  replace(_book: string, e: LessonPractice): Promise<void> {
    this.writes++;
    this.entries.set(e.lessonId, e);
    return Promise.resolve();
  }
  drop(_book: string, lessonId: string): Promise<void> {
    this.writes++;
    this.entries.delete(lessonId);
    return Promise.resolve();
  }
  flagged: string[] = [];
  setReviewed(_book: string, lessonId: string, reviewed: boolean): Promise<void> {
    this.writes++;
    this.flagged.push(lessonId);
    const found = this.entries.get(lessonId);
    if (found) this.entries.set(lessonId, { ...found, reviewed });
    return Promise.resolve();
  }
}

class FakeCache implements EnrichCacheInterface {
  forgotten: string[] = [];
  get(): Promise<PracticeDraft | null> {
    return Promise.resolve(null);
  }
  put(): Promise<void> {
    return Promise.resolve();
  }
  forget(_book: string, lessonId: string): Promise<void> {
    this.forgotten.push(lessonId);
    return Promise.resolve();
  }
}

const source: LessonSourceInterface = { lessons: () => Promise.resolve(lessons) };

const setup = (...entries: LessonPractice[]) => {
  const store = new FakeStore();
  const cache = new FakeCache();
  for (const e of entries) store.entries.set(e.lessonId, e);
  return { store, cache, review: new ReviewPractice(source, store, cache, new PracticePolicy()) };
};

describe('ReviewPractice', () => {
  it('queues only unreviewed entries in lesson order', async () => {
    const { review } = setup(
      entry('b/b', false, 'Love follows faith.'),
      entry('b/a', true),
      entry('b/c', false, 'Hope endures.'),
    );
    const queue = await review.queue('book');
    expect(queue.map((i) => i.lesson.lessonId)).toEqual(['b/b', 'b/c']);
    expect(queue[0]?.practice.lessonId).toBe('b/b');
  });

  it('approves a valid draft', async () => {
    const { review, store } = setup(entry('b/a'));
    expect(await review.approve('book', 'b/a')).toEqual({ ok: true });
    expect(store.entries.get('b/a')?.reviewed).toBe(true);
    expect(store.flagged).toEqual(['b/a']);
  });

  it('approves the draft as shown when it was edited on screen', async () => {
    const { review, store } = setup(entry('b/a'));
    const { checks, cards, exam } = entry('b/a');
    const shown: PracticeDraft = { summary: 'Edited on screen.', checks, cards, exam };
    expect(await review.approve('book', 'b/a', shown)).toEqual({ ok: true });
    expect(store.entries.get('b/a')).toEqual({
      ...entry('b/a', true),
      summary: 'Edited on screen.',
    });
    expect(store.flagged).toEqual([]);
    const same: PracticeDraft = { summary: 'Edited on screen.', checks, cards, exam };
    expect(await review.approve('book', 'b/a', same)).toEqual({ ok: true });
    expect(store.flagged).toEqual(['b/a']);
  });

  it('refuses to approve an on-screen edit the policy rejects', async () => {
    const { review, store } = setup(entry('b/a'));
    const { summary, checks, cards, exam } = entry('b/a', false, 'Not in the lesson.');
    const bad: PracticeDraft = { summary, checks, cards, exam };
    const result = await review.approve('book', 'b/a', bad);
    expect(result.ok).toBe(false);
    expect(store.writes).toBe(0);
  });

  it('refuses to approve a draft the policy rejects', async () => {
    const { review, store } = setup(entry('b/a', false, 'Not in the lesson.'));
    const result = await review.approve('book', 'b/a');
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.problems).toEqual([expect.stringMatching(/quote/)]);
    expect(store.writes).toBe(0);
  });

  it('refuses an invalid edit and leaves the file alone', async () => {
    const { review, store } = setup(entry('b/a'));
    const bad = {
      ...entry('b/a'),
      checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 5, explain: 'A.' }],
    };
    const result = await review.edit('book', bad);
    expect(result).toEqual({ ok: false, problems: [expect.stringMatching(/answer 5/)] });
    expect(store.writes).toBe(0);
  });

  it('saves a valid edit and keeps it unreviewed', async () => {
    const { review, store } = setup(entry('b/a'));
    const edited = { ...entry('b/a', true), summary: 'Edited recap.' };
    expect(await review.edit('book', edited)).toEqual({ ok: true });
    expect(store.entries.get('b/a')).toEqual({ ...edited, reviewed: false });
  });

  it('drops an entry and forgets its cached draft', async () => {
    const { review, store, cache } = setup(entry('b/a'));
    expect(await review.drop('book', 'b/a')).toEqual({ ok: true });
    expect(store.entries.has('b/a')).toBe(false);
    expect(cache.forgotten).toEqual(['b/a']);
  });

  it('answers an unknown lesson', async () => {
    const { review, store } = setup(entry('b/a'));
    const missing = { ok: false, problems: ['no such lesson'] };
    expect(await review.approve('book', 'b/zz')).toEqual(missing);
    expect(await review.edit('book', entry('b/zz'))).toEqual(missing);
    expect(await review.drop('book', 'b/b')).toEqual(missing);
    expect(store.writes).toBe(0);
  });
});
