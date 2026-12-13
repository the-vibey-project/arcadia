import { describe, expect, it } from 'vitest';
import type { LessonDeck } from '@arcadia/domain';
import { DeckDraftKind, DraftSlides } from '../src/draft-slides';
import type {
  DeckDraft,
  DeckStoreInterface,
  DraftOutcome,
  EnrichCacheInterface,
  EnricherInterface,
  LessonText,
} from '../src/interfaces/enrich-ports.interface';

const lesson: LessonText = {
  lessonId: 'b/c/l',
  title: 'L',
  body: 'Opening words.\n\n## Part\n\nMore.',
};
const point = (n: number) => `Point ${String(n)}.`;
const good: DeckDraft = {
  slides: [
    { title: 'Opening', section: '', points: [point(1), point(2), point(3)] },
    { title: 'Part', section: 'Part', points: [point(1), point(2), point(3), point(4)] },
  ],
};

class MemoryDecks implements DeckStoreInterface {
  decks: LessonDeck[] = [];
  load = () => Promise.resolve(this.decks);
  addDrafts = (_book: string, decks: LessonDeck[]) => {
    this.decks.push(...decks);
    return Promise.resolve();
  };
  setReviewed = () => Promise.resolve();
}

const enricher = (answers: DeckDraft[]): EnricherInterface<DeckDraft> => ({
  model: 'fake',
  ready: () => Promise.resolve(),
  worstCaseMicros: () => 100,
  expectedMicros: () => 50,
  cacheKey: () => 'k',
  draft: (): Promise<DraftOutcome<DeckDraft>> =>
    Promise.resolve({ kind: 'draft', draft: answers.shift() as DeckDraft, costMicros: 40 }),
});
const noCache: EnrichCacheInterface<DeckDraft> = {
  get: () => Promise.resolve(null),
  put: () => Promise.resolve(),
  forget: () => Promise.resolve(),
};
const cap = () => {
  let spent = 0;
  return {
    reserve: (micros: number) => ({ id: 1, micros }),
    settle: (_h: unknown, actual: number) => {
      spent += actual;
    },
    release: () => undefined,
    get spentMicros() {
      return spent;
    },
  };
};

describe('DraftSlides', () => {
  it('keeps a deck that covers the lesson, unreviewed, after one repair', async () => {
    const store = new MemoryDecks();
    const missing: DeckDraft = { slides: [good.slides[0] as DeckDraft['slides'][number]] };
    const slides = new DraftSlides(
      { lessons: () => Promise.resolve([lesson]) },
      store,
      noCache,
      enricher([missing, good]),
    );
    const plan = await slides.plan('b', {});
    const report = await slides.run(plan, cap(), () => undefined);
    expect(report.drafted).toEqual(['b/c/l']);
    expect(store.decks).toEqual([{ lessonId: 'b/c/l', reviewed: false, ...good }]);
    expect(await slides.plan('b', {})).toMatchObject({ todo: [] });
  });

  it('names what a deck leaves out', () => {
    const kind = new DeckDraftKind(new MemoryDecks());
    expect(kind.problems(lesson, { slides: [] })).toContain('no slide covers the section "Part"');
  });
});
