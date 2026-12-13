// Approving drafted quizzes (arcadia approve, and arcadia review's assignment sections). Approval
// and edits are checked as drafting checks them, by QuizPolicy against the text of the quiz's
// unit's lessons and their practice checks' prompts, so nothing approved here fails later. An
// edit leaves the quiz unreviewed; approving what the screen shows saves any unsaved edit with
// it. Dropping a draft also forgets its cached copy, so the next arcadia coursework drafts it
// afresh.
import { QuizPolicy, type QuizDraft, type QuizPolicyInterface } from '@arcadia/domain';
import { draftOf, unitPracticePrompts, unitText } from './draft-coursework';
import type { Course } from './interfaces/assignment-ports.interface';
import type {
  CourseStoreInterface,
  LessonPracticeSourceInterface,
  OutlineStoreInterface,
} from './interfaces/coursework-ports.interface';
import type {
  EnrichCacheInterface,
  LessonSourceInterface,
} from './interfaces/enrich-ports.interface';
import type { ReviewResult } from './review-practice';

export interface CourseworkReviewItem {
  id: string;
  unitTitle: string;
  brief: string;
  lessonTitles: readonly string[];
  draft: QuizDraft;
}

/** The unit an assignment belongs to, as far as course.yaml and the outline know it. */
interface UnitOf {
  title: string;
  brief: string;
  lessons: readonly string[];
}

interface Found {
  draft: QuizDraft;
  reviewed: boolean;
}

const MISSING: ReviewResult = { ok: false, problems: ['no such assignment'] };

/** The draft's content in a fixed order, to tell an edited draft from an untouched one. */
function canonical(d: QuizDraft): string {
  return JSON.stringify([
    d.title,
    d.hours,
    d.scenario,
    d.questions.map((q) => [q.prompt, q.choices, q.answer, q.quote]),
  ]);
}

export class ReviewCoursework {
  constructor(
    private readonly lessons: LessonSourceInterface,
    private readonly practice: LessonPracticeSourceInterface,
    private readonly courses: CourseStoreInterface,
    private readonly outlines: OutlineStoreInterface,
    private readonly cache: EnrichCacheInterface<QuizDraft>,
    private readonly policy: QuizPolicyInterface = new QuizPolicy(),
  ) {}

  /** Unreviewed quizzes, in course.yaml order. */
  async queue(bookSlug: string): Promise<CourseworkReviewItem[]> {
    const course = await this.courses.load(bookSlug);
    const titles = new Map(
      (await this.lessons.lessons(bookSlug)).map((l) => [l.lessonId, l.title]),
    );
    const items: CourseworkReviewItem[] = [];
    for (const key of course?.assignments ?? []) {
      if (key.reviewed) continue;
      const unit = await this.#unit(bookSlug, course, key.id);
      items.push({
        id: key.id,
        unitTitle: unit.title,
        brief: unit.brief,
        lessonTitles: unit.lessons.map((id) => titles.get(id) ?? id),
        draft: draftOf(key),
      });
    }
    return items;
  }

  /** Approves the draft; `shown` is what the screen holds, unsaved edits included. */
  async approve(bookSlug: string, id: string, shown?: QuizDraft): Promise<ReviewResult> {
    const found = await this.#find(bookSlug, id);
    if (!found) return MISSING;
    const edited = shown !== undefined && canonical(shown) !== canonical(found.draft);
    const draft = edited ? shown : found.draft;
    const problems = await this.#problems(bookSlug, id, draft);
    if (problems.length > 0) return { ok: false, problems };
    if (edited) await this.courses.replace(bookSlug, id, draft);
    await this.courses.setReviewed(bookSlug, id, true);
    return { ok: true };
  }

  /** Saves an edit, which leaves the assignment unreviewed until it is approved. */
  async edit(bookSlug: string, id: string, draft: QuizDraft): Promise<ReviewResult> {
    const found = await this.#find(bookSlug, id);
    if (!found) return MISSING;
    const problems = await this.#problems(bookSlug, id, draft);
    if (problems.length > 0) return { ok: false, problems };
    await this.courses.replace(bookSlug, id, draft);
    if (found.reviewed) await this.courses.setReviewed(bookSlug, id, false);
    return { ok: true };
  }

  async drop(bookSlug: string, id: string): Promise<ReviewResult> {
    if (!(await this.#find(bookSlug, id))) return MISSING;
    await this.courses.drop(bookSlug, id);
    await this.cache.forget(bookSlug, id);
    return { ok: true };
  }

  /** Outlined assignments that course.yaml does not define yet, in week order. */
  async undrafted(bookSlug: string): Promise<string[]> {
    const outline = await this.outlines.load(bookSlug);
    const course = await this.courses.load(bookSlug);
    const defined = new Set(course?.assignments.map((a) => a.id));
    return (outline?.units ?? []).map((u) => u.assignment.id).filter((id) => !defined.has(id));
  }

  async #problems(bookSlug: string, id: string, draft: QuizDraft): Promise<string[]> {
    const course = await this.courses.load(bookSlug);
    const { lessons } = await this.#unit(bookSlug, course, id);
    return this.policy.problems(
      draft,
      unitText(await this.lessons.lessons(bookSlug), lessons),
      unitPracticePrompts(await this.practice.load(bookSlug), lessons),
    );
  }

  /**
   * The assignment's unit: its lessons as course.yaml lists them (what is published), else as
   * the outline does; its brief from the outline. A hand-written course has no outline.
   */
  async #unit(bookSlug: string, course: Course | null, id: string): Promise<UnitOf> {
    const outlined = (await this.outlines.load(bookSlug))?.units.find(
      (u) => u.assignment.id === id,
    );
    const listed = course?.units.find((u) => u.assignments.includes(id));
    return {
      title: listed?.title ?? outlined?.title ?? '',
      brief: outlined?.assignment.brief ?? '',
      lessons: listed?.lessons ?? outlined?.lessons ?? [],
    };
  }

  async #find(bookSlug: string, id: string): Promise<Found | null> {
    const key = (await this.courses.load(bookSlug))?.assignments.find((a) => a.id === id);
    return key ? { draft: draftOf(key), reviewed: key.reviewed } : null;
  }
}
