// Drafts the slide decks a book is missing (arcadia slides): DraftBook with the deck checks,
// so a deck is kept only when it covers every section of its lesson (DeckPolicy).
import { DeckPolicy, type DeckPolicyInterface } from '@arcadia/domain';
import { DraftBook } from './draft-book';
import type {
  DeckDraft,
  DeckStoreInterface,
  DraftKindInterface,
  EnrichCacheInterface,
  EnricherInterface,
  LessonSourceInterface,
  LessonText,
} from './interfaces/enrich-ports.interface';

export class DeckDraftKind implements DraftKindInterface<DeckDraft> {
  constructor(
    private readonly store: DeckStoreInterface,
    private readonly policy: DeckPolicyInterface = new DeckPolicy(),
  ) {}

  async done(bookSlug: string): Promise<ReadonlySet<string>> {
    return new Set((await this.store.load(bookSlug)).map((d) => d.lessonId));
  }

  problems(lesson: LessonText, draft: DeckDraft): string[] {
    return this.policy.problems(draft.slides, lesson.body);
  }

  save(bookSlug: string, lessonId: string, draft: DeckDraft): Promise<void> {
    return this.store.addDrafts(bookSlug, [{ lessonId, reviewed: false, ...draft }]);
  }
}

export class DraftSlides extends DraftBook<DeckDraft> {
  constructor(
    lessons: LessonSourceInterface,
    store: DeckStoreInterface,
    cache: EnrichCacheInterface<DeckDraft>,
    enricher: EnricherInterface<DeckDraft>,
  ) {
    super(lessons, new DeckDraftKind(store), cache, enricher);
  }
}
