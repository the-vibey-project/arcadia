// Drafts the practice a book is missing (arcadia enrich): DraftBook with practice's checks.
import type { LessonPractice, PracticePolicyInterface } from '@arcadia/domain';
import { DraftBook } from './draft-book';
import type {
  DraftKindInterface,
  EnrichCacheInterface,
  EnricherInterface,
  LessonSourceInterface,
  LessonText,
  PracticeDraft,
  PracticeStoreInterface,
} from './interfaces/enrich-ports.interface';

export type { EnrichPlan, EnrichReport } from './draft-book';

/** Drafts aim higher than the published floor: enough cards for review, one exam item. */
export const DRAFT_MIN_CARDS = 3;
export const DRAFT_MIN_EXAM = 1;

export class PracticeDraftKind implements DraftKindInterface<PracticeDraft> {
  constructor(
    private readonly store: PracticeStoreInterface,
    private readonly policy: PracticePolicyInterface,
  ) {}

  /**
   * Lessons whose practice is complete. Practice without flashcards (the v1 format) is not: it
   * leaves the daily review empty, so it is drafted again.
   */
  async done(bookSlug: string): Promise<ReadonlySet<string>> {
    const all = await this.store.load(bookSlug);
    return new Set(all.filter((p) => 'cards' in p && p.cards.length > 0).map((p) => p.lessonId));
  }

  problems(lesson: LessonText, draft: PracticeDraft): string[] {
    const found = this.policy.problems(
      { lessonId: lesson.lessonId, reviewed: false, ...draft },
      lesson.body,
    );
    if (draft.cards.length < DRAFT_MIN_CARDS) {
      found.push(`needs at least ${String(DRAFT_MIN_CARDS)} cards`);
    }
    if (draft.exam.length < DRAFT_MIN_EXAM) {
      found.push(`needs at least ${String(DRAFT_MIN_EXAM)} exam item`);
    }
    return found;
  }

  save(bookSlug: string, lessonId: string, draft: PracticeDraft): Promise<void> {
    const entry: LessonPractice = { lessonId, reviewed: false, ...draft };
    return this.store.addDrafts(bookSlug, [entry]);
  }
}

export class EnrichBook extends DraftBook<PracticeDraft> {
  constructor(
    lessons: LessonSourceInterface,
    store: PracticeStoreInterface,
    cache: EnrichCacheInterface,
    enricher: EnricherInterface,
    policy: PracticePolicyInterface,
  ) {
    super(lessons, new PracticeDraftKind(store, policy), cache, enricher);
  }
}
