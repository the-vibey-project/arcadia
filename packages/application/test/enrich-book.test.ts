import { describe, expect, it } from 'vitest';
import { PracticePolicy, type LessonPractice } from '@arcadia/domain';
import {
  EnrichBook,
  type DraftOutcome,
  type EnrichCacheInterface,
  type EnricherInterface,
  type LessonSourceInterface,
  type LessonText,
  type PracticeDraft,
  type PracticeStoreInterface,
  type SpendingCapInterface,
  type SpendingHold,
} from '../src';

const lesson = (id: string): LessonText => ({
  lessonId: id,
  title: `Lesson ${id}`,
  body: `Grace comes first in ${id}. Faith answers grace. Love follows faith.`,
});

const draftFor = (l: LessonText, cards = 3, exam = 1): PracticeDraft => ({
  summary: 'Grace, then faith, then love.',
  checks: [
    { prompt: 'What comes first?', choices: ['Grace', 'Works'], answer: 0, explain: 'Grace.' },
  ],
  cards: Array.from({ length: cards }, (_, i) => ({
    front: `Card ${String(i)}`,
    back: 'Grace',
    quote: `Grace comes first in ${l.lessonId}.`,
  })),
  exam: Array.from({ length: exam }, () => ({
    prompt: 'What answers grace?',
    choices: ['Faith', 'Fear'],
    answer: 0,
    explain: 'Faith answers grace.',
    quote: 'Faith answers grace.',
  })),
});

class FakeLessons implements LessonSourceInterface {
  constructor(private readonly all: LessonText[]) {}
  lessons(): Promise<LessonText[]> {
    return Promise.resolve(this.all);
  }
}

class FakeStore implements PracticeStoreInterface {
  entries = new Map<string, LessonPractice>();
  writes = 0;
  load(): Promise<LessonPractice[]> {
    return Promise.resolve([...this.entries.values()]);
  }
  addDrafts(_book: string, drafts: LessonPractice[]): Promise<void> {
    this.writes++;
    for (const d of drafts) this.entries.set(d.lessonId, d);
    return Promise.resolve();
  }
  replace(_book: string, entry: LessonPractice): Promise<void> {
    this.entries.set(entry.lessonId, entry);
    return Promise.resolve();
  }
  drop(_book: string, lessonId: string): Promise<void> {
    this.entries.delete(lessonId);
    return Promise.resolve();
  }
  setReviewed(): Promise<void> {
    return Promise.resolve();
  }
}

class FakeCache implements EnrichCacheInterface {
  saved = new Map<string, { key: string; draft: PracticeDraft }>();
  get(_book: string, id: string, key: string): Promise<PracticeDraft | null> {
    const hit = this.saved.get(id);
    return Promise.resolve(hit?.key === key ? hit.draft : null);
  }
  put(_book: string, id: string, key: string, draft: PracticeDraft): Promise<void> {
    this.saved.set(id, { key, draft });
    return Promise.resolve();
  }
  forget(_book: string, id: string): Promise<void> {
    this.saved.delete(id);
    return Promise.resolve();
  }
}

type Script = (l: LessonText, problems?: string[]) => DraftOutcome | Error;

class FakeEnricher implements EnricherInterface {
  readonly model = 'fake';
  ready(): Promise<void> {
    return Promise.resolve();
  }
  calls: { id: string; problems: string[] | undefined }[] = [];
  constructor(
    private readonly script: Script = (l) => ({
      kind: 'draft',
      draft: draftFor(l),
      costMicros: 10_000,
    }),
  ) {}
  worstCaseMicros(): number {
    return 100_000;
  }
  expectedMicros(): number {
    return 20_000;
  }
  cacheKey(l: LessonText): string {
    return `key-${l.lessonId}`;
  }
  draft(l: LessonText, problems?: string[]): Promise<DraftOutcome> {
    this.calls.push({ id: l.lessonId, problems });
    const out = this.script(l, problems);
    return out instanceof Error ? Promise.reject(out) : Promise.resolve(out);
  }
}

class Cap implements SpendingCapInterface {
  spentMicros = 0;
  #held = new Map<number, number>();
  #next = 1;
  constructor(private readonly cap: number) {}
  reserve(micros: number): SpendingHold | null {
    let held = 0;
    for (const m of this.#held.values()) held += m;
    if (this.spentMicros + held + micros > this.cap) return null;
    const hold = { id: this.#next++, micros };
    this.#held.set(hold.id, micros);
    return hold;
  }
  settle(hold: SpendingHold, actual: number): void {
    this.#held.delete(hold.id);
    this.spentMicros += actual;
  }
  release(hold: SpendingHold): void {
    this.#held.delete(hold.id);
  }
}

const setup = (all: LessonText[], enricher = new FakeEnricher()) => {
  const store = new FakeStore();
  const cache = new FakeCache();
  const lines: string[] = [];
  const enrich = new EnrichBook(new FakeLessons(all), store, cache, enricher, new PracticePolicy());
  const log = (line: string) => lines.push(line);
  return { store, cache, enricher, enrich, lines, log };
};

describe('EnrichBook', () => {
  it('treats practice with no cards as not yet drafted', async () => {
    const lessons = [lesson('b/c/one'), lesson('b/c/two')];
    const { store, enrich } = setup(lessons);
    store.entries.set('b/c/one', {
      lessonId: 'b/c/one',
      reviewed: true,
      ...draftFor(lessons[0] as LessonText, 0),
    });
    store.entries.set('b/c/two', {
      lessonId: 'b/c/two',
      reviewed: true,
      ...draftFor(lessons[1] as LessonText),
    });
    const plan = await enrich.plan('b', {});
    expect(plan.todo.map((l) => l.lessonId)).toEqual(['b/c/one']);
  });

  it('plans only lessons without practice', async () => {
    const { store, enrich } = setup([lesson('a'), lesson('b'), lesson('c')]);
    store.entries.set('b', { lessonId: 'b', reviewed: true, ...draftFor(lesson('b')) });
    const plan = await enrich.plan('book', {});
    expect(plan.todo.map((l) => l.lessonId)).toEqual(['a', 'c']);
    expect(plan.expectedMicros).toBe(40_000);
    expect(plan.worstCaseMicros).toBe(200_000);
    expect((await enrich.plan('book', { limit: 1 })).todo.map((l) => l.lessonId)).toEqual(['a']);
    expect((await enrich.plan('book', { only: ['c'] })).todo.map((l) => l.lessonId)).toEqual(['c']);
  });

  it('skips drafted lessons and reuses the cache', async () => {
    const { cache, enrich, enricher, store, log } = setup([lesson('a'), lesson('b')]);
    await cache.put('book', 'a', 'key-a', draftFor(lesson('a')));
    const plan = await enrich.plan('book', {});
    expect(plan.cached).toBe(1);
    expect(plan.worstCaseMicros).toBe(100_000);
    const report = await enrich.run(plan, new Cap(1_000_000), log);
    expect(report.reused).toEqual(['a']);
    expect(report.drafted).toEqual(['b']);
    expect(enricher.calls.map((c) => c.id)).toEqual(['b']);
    expect(store.entries.get('a')?.reviewed).toBe(false);
  });

  it('writes valid drafts as unreviewed and caches them', async () => {
    const { cache, enrich, store, log, lines } = setup([lesson('a')]);
    const cap = new Cap(1_000_000);
    const report = await enrich.run(await enrich.plan('book', {}), cap, log);
    expect(report).toMatchObject({
      drafted: ['a'],
      failed: [],
      skippedForBudget: [],
      spentMicros: 10_000,
    });
    expect(store.entries.get('a')).toMatchObject({ lessonId: 'a', reviewed: false });
    expect(cache.saved.get('a')?.key).toBe('key-a');
    expect(cap.spentMicros).toBe(10_000);
    expect(lines).toEqual(['drafted a ($0.0100)']);
  });

  it('repairs once with the policy problems', async () => {
    const bad = (l: LessonText): PracticeDraft => ({
      ...draftFor(l),
      cards: draftFor(l).cards.map((c) => ({ ...c, quote: 'Not in the lesson.' })),
    });
    const enricher = new FakeEnricher((l, problems) => ({
      kind: 'draft',
      draft: problems ? draftFor(l) : bad(l),
      costMicros: 10_000,
    }));
    const { enrich, log } = setup([lesson('a')], enricher);
    const report = await enrich.run(await enrich.plan('book', {}), new Cap(1_000_000), log);
    expect(report.drafted).toEqual(['a']);
    expect(report.spentMicros).toBe(20_000);
    expect(enricher.calls[1]?.problems?.[0]).toMatch(/quote/);
  });

  it('reports a draft that still fails after one repair', async () => {
    const enricher = new FakeEnricher((l) => ({
      kind: 'draft',
      draft: draftFor(l, 2, 0),
      costMicros: 10_000,
    }));
    const { enrich, store, log, lines } = setup([lesson('a')], enricher);
    const report = await enrich.run(await enrich.plan('book', {}), new Cap(1_000_000), log);
    expect(report.failed).toEqual([
      { lessonId: 'a', reason: 'needs at least 3 cards; needs at least 1 exam item' },
    ]);
    expect(report.spentMicros).toBe(20_000);
    expect(store.writes).toBe(0);
    expect(lines).toEqual(['failed a: needs at least 3 cards; needs at least 1 exam item']);
  });

  it('settles failures too', async () => {
    const enricher = new FakeEnricher(() => ({
      kind: 'failed',
      reason: 'refused',
      costMicros: 5_000,
    }));
    const { enrich, log } = setup([lesson('a')], enricher);
    const report = await enrich.run(await enrich.plan('book', {}), new Cap(1_000_000), log);
    expect(report).toMatchObject({
      failed: [{ lessonId: 'a', reason: 'refused' }],
      spentMicros: 5_000,
    });
    expect(enricher.calls).toHaveLength(1);
  });

  it('records a call that throws and goes on', async () => {
    const enricher = new FakeEnricher((l) =>
      l.lessonId === 'a'
        ? new Error('network down')
        : { kind: 'draft', draft: draftFor(l), costMicros: 10_000 },
    );
    const { enrich, log } = setup([lesson('a'), lesson('b')], enricher);
    const cap = new Cap(1_000_000);
    const report = await enrich.run(await enrich.plan('book', {}), cap, log);
    expect(report.failed).toEqual([{ lessonId: 'a', reason: 'network down' }]);
    expect(report.drafted).toEqual(['b']);
    expect(cap.reserve(990_000)).not.toBeNull();
  });

  it('stops before the call that would pass the cap', async () => {
    const { enrich, store, log, lines } = setup([lesson('a'), lesson('b'), lesson('c')]);
    const report = await enrich.run(await enrich.plan('book', {}), new Cap(115_000), log);
    expect(report.drafted).toEqual(['a', 'b']);
    expect(report.skippedForBudget).toEqual(['c']);
    expect(store.writes).toBe(2);
    expect(lines.at(-1)).toBe('skipped c: over budget');
  });

  it('skips a repair that would pass the cap', async () => {
    const enricher = new FakeEnricher((l) => ({
      kind: 'draft',
      draft: draftFor(l, 2),
      costMicros: 100_000,
    }));
    const { enrich, log } = setup([lesson('a'), lesson('b')], enricher);
    const report = await enrich.run(await enrich.plan('book', {}), new Cap(150_000), log);
    expect(report.skippedForBudget).toEqual(['a', 'b']);
    expect(report.spentMicros).toBe(100_000);
  });
});
