// arcadia review: the author approves, edits or drops each drafted entry. Approval and edits are
// checked by the same PracticePolicy the build uses, so nothing approved here can fail the
// build later. Approving what is on screen saves any unsaved edit with it, so what the author
// sees is what gets approved; an untouched draft only has its flag flipped, which keeps any
// comments inside the entry. Dropping a draft also forgets its cached copy, so the next
// arcadia enrich drafts the lesson afresh instead of restoring what was rejected.
import type { LessonPractice, PracticePolicyInterface } from '@arcadia/domain';
import type {
  EnrichCacheInterface,
  LessonSourceInterface,
  PracticeDraft,
  LessonText,
  PracticeStoreInterface,
} from './interfaces/enrich-ports.interface';

export interface ReviewItem {
  lesson: LessonText;
  practice: LessonPractice;
}

export type ReviewResult = { ok: true } | { ok: false; problems: string[] };

const MISSING: ReviewResult = { ok: false, problems: ['no such lesson'] };

/** The draft's content in a fixed key order, to tell an edited draft from an untouched one. */
const canonical = (d: PracticeDraft): string =>
  JSON.stringify([
    d.summary,
    d.checks.map((c) => [c.prompt, c.choices, c.answer, c.explain]),
    d.cards.map((c) => [c.front, c.back, c.quote]),
    d.exam.map((e) => [e.prompt, e.choices, e.answer, e.explain, e.quote]),
  ]);

export class ReviewPractice {
  constructor(
    private readonly lessons: LessonSourceInterface,
    private readonly store: PracticeStoreInterface,
    private readonly cache: EnrichCacheInterface,
    private readonly policy: PracticePolicyInterface,
  ) {}

  /** Unreviewed entries, in reading order, each beside its lesson. */
  async queue(bookSlug: string): Promise<ReviewItem[]> {
    const drafts = new Map(
      (await this.store.load(bookSlug)).filter((p) => !p.reviewed).map((p) => [p.lessonId, p]),
    );
    const items: ReviewItem[] = [];
    for (const lesson of await this.lessons.lessons(bookSlug)) {
      const practice = drafts.get(lesson.lessonId);
      if (practice) items.push({ lesson, practice });
    }
    return items;
  }

  /** Approves the draft; `shown` is what the screen holds, unsaved edits included. */
  async approve(bookSlug: string, lessonId: string, shown?: PracticeDraft): Promise<ReviewResult> {
    const found = await this.#find(bookSlug, lessonId);
    if (!found) return MISSING;
    if (shown && canonical(shown) !== canonical(found.practice)) {
      return this.#save(bookSlug, { lessonId, reviewed: true, ...shown }, found.lesson);
    }
    const problems = this.policy.problems(found.practice, found.lesson.body);
    if (problems.length > 0) return { ok: false, problems };
    await this.store.setReviewed(bookSlug, lessonId, true);
    return { ok: true };
  }

  async edit(bookSlug: string, entry: LessonPractice): Promise<ReviewResult> {
    const found = await this.#find(bookSlug, entry.lessonId);
    if (!found) return MISSING;
    return this.#save(bookSlug, { ...entry, reviewed: false }, found.lesson);
  }

  async drop(bookSlug: string, lessonId: string): Promise<ReviewResult> {
    if (!(await this.#find(bookSlug, lessonId))) return MISSING;
    await this.store.drop(bookSlug, lessonId);
    await this.cache.forget(bookSlug, lessonId);
    return { ok: true };
  }

  async #save(bookSlug: string, entry: LessonPractice, lesson: LessonText): Promise<ReviewResult> {
    const problems = this.policy.problems(entry, lesson.body);
    if (problems.length > 0) return { ok: false, problems };
    await this.store.replace(bookSlug, entry);
    return { ok: true };
  }

  async #find(bookSlug: string, lessonId: string): Promise<ReviewItem | null> {
    const lesson = (await this.lessons.lessons(bookSlug)).find((l) => l.lessonId === lessonId);
    const practice = (await this.store.load(bookSlug)).find((p) => p.lessonId === lessonId);
    return lesson && practice ? { lesson, practice } : null;
  }
}
