// DraftBook never loses a paid draft: a check that throws is a failed attempt, the cache holds
// a draft before the store is asked to write it, and a store that refuses one fails that item
// only, so the run goes on to the next.
import { describe, expect, it } from 'vitest';
import {
  DraftBook,
  type DraftKindInterface,
  type DraftOutcome,
  type EnrichCacheInterface,
  type EnricherInterface,
  type LessonSourceInterface,
  type LessonText,
  type SpendingCapInterface,
  type SpendingHold,
} from '../src';

const item = (id: string): LessonText => ({ lessonId: id, title: id, body: `Body of ${id}.` });

class Lessons implements LessonSourceInterface {
  constructor(private readonly all: LessonText[]) {}
  lessons(): Promise<LessonText[]> {
    return Promise.resolve(this.all);
  }
}

class Kind implements DraftKindInterface<string> {
  saved: string[] = [];
  /** Ids whose check throws, and ids whose save throws. */
  throwOnCheck = new Set<string>();
  throwOnSave = new Set<string>();
  constructor(private readonly log: string[]) {}
  done(): Promise<ReadonlySet<string>> {
    return Promise.resolve(new Set());
  }
  problems(lesson: LessonText): Promise<string[]> {
    if (this.throwOnCheck.has(lesson.lessonId)) {
      return Promise.reject(new Error('no outline yet'));
    }
    return Promise.resolve([]);
  }
  save(_book: string, id: string, draft: string): Promise<void> {
    this.log.push(`save ${id}`);
    if (this.throwOnSave.has(id)) return Promise.reject(new Error('course.yaml: title is empty'));
    this.saved.push(draft);
    return Promise.resolve();
  }
}

class Cache implements EnrichCacheInterface<string> {
  saved = new Map<string, string>();
  constructor(private readonly log: string[]) {}
  get(_book: string, id: string): Promise<string | null> {
    return Promise.resolve(this.saved.get(id) ?? null);
  }
  put(_book: string, id: string, _key: string, draft: string): Promise<void> {
    this.log.push(`cache ${id}`);
    this.saved.set(id, draft);
    return Promise.resolve();
  }
  forget(): Promise<void> {
    return Promise.resolve();
  }
}

class Enricher implements EnricherInterface<string> {
  readonly model = 'fake';
  calls = 0;
  ready(): Promise<void> {
    return Promise.resolve();
  }
  worstCaseMicros(): number {
    return 100;
  }
  expectedMicros(): number {
    return 10;
  }
  cacheKey(l: LessonText): string {
    return l.lessonId;
  }
  draft(l: LessonText): Promise<DraftOutcome<string>> {
    this.calls++;
    return Promise.resolve({ kind: 'draft', draft: `draft of ${l.lessonId}`, costMicros: 10 });
  }
}

/** A cap that never runs out. */
class Cap implements SpendingCapInterface {
  spentMicros = 0;
  reserve(micros: number): SpendingHold {
    return { id: 1, micros };
  }
  settle(_hold: SpendingHold, actual: number): void {
    this.spentMicros += actual;
  }
  release(): void {
    return undefined;
  }
}

const setup = (ids: string[]) => {
  const log: string[] = [];
  const kind = new Kind(log);
  const cache = new Cache(log);
  const enricher = new Enricher();
  const book = new DraftBook(new Lessons(ids.map(item)), kind, cache, enricher);
  const run = async () => book.run(await book.plan('b', {}), new Cap(), () => undefined);
  return { log, kind, cache, enricher, run };
};

describe('DraftBook', () => {
  it('fails an item whose check throws, and goes on', async () => {
    const { kind, enricher, run } = setup(['a', 'b']);
    kind.throwOnCheck.add('a');
    const report = await run();
    expect(report.failed).toEqual([{ lessonId: 'a', reason: 'no outline yet' }]);
    expect(report.drafted).toEqual(['b']);
    expect(enricher.calls).toBe(2);
  });

  it('caches a draft before the store writes it', async () => {
    const { log, run } = setup(['a']);
    await run();
    expect(log).toEqual(['cache a', 'save a']);
  });

  it('keeps a draft the store refuses in the cache, fails that item and goes on', async () => {
    const { kind, cache, run } = setup(['a', 'b']);
    kind.throwOnSave.add('a');
    const report = await run();
    expect(report.failed).toEqual([{ lessonId: 'a', reason: 'course.yaml: title is empty' }]);
    expect(report.drafted).toEqual(['b']);
    expect(cache.saved.get('a')).toBe('draft of a');
    expect(kind.saved).toEqual(['draft of b']);
  });

  it('fails a reused draft the store refuses, and goes on', async () => {
    const { kind, enricher, run } = setup(['a', 'b']);
    kind.throwOnSave.add('a');
    await run();
    const report = await run();
    expect(report.failed).toEqual([{ lessonId: 'a', reason: 'course.yaml: title is empty' }]);
    expect(report.reused).toEqual(['b']);
    expect(enricher.calls).toBe(2);
  });
});
