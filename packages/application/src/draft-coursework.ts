// Drafts a book's coursework (arcadia coursework) in two stages, each a DraftBook run: first a
// course outline (units of lessons, one assignment brief each, OutlinePolicy), then one quiz
// per outlined unit that course.yaml does not settle yet (QuizPolicy, against the text of that
// unit's lessons and the prompts of their practice checks). A reviewed quiz is settled, and so
// is an unreviewed one that still passes QuizPolicy; an unreviewed one that fails it (drafted
// under an older rule) is drafted again and replaces its entry, and only those are priced. An
// assignment's item holds only its own unit, so its cache key ignores the other units; they
// travel as context.
import {
  OutlinePolicy,
  QuizPolicy,
  type CourseworkOutline,
  type OutlineFacts,
  type OutlinePolicyInterface,
  type QuizDraft,
  type QuizPolicyInterface,
} from '@arcadia/domain';
import { DraftBook } from './draft-book';
import type { AssignmentKey } from './interfaces/assignment-ports.interface';
import type {
  CourseStoreInterface,
  LessonPracticeChecks,
  LessonPracticeSourceInterface,
  LessonSummariesInterface,
  OutlineStoreInterface,
} from './interfaces/coursework-ports.interface';
import type {
  DraftKindInterface,
  EnrichCacheInterface,
  EnricherInterface,
  LessonSourceInterface,
  LessonText,
} from './interfaces/enrich-ports.interface';

export type OutlineFactsSource = (bookSlug: string) => Promise<OutlineFacts>;

const OUTLINE = '#outline';

/** The one item the outline stage drafts for a book. */
export const outlineItemId = (bookSlug: string) => bookSlug + OUTLINE;

/** An assignment id is `<book>/<slug>` (OutlinePolicy holds outlines to it). */
const bookOf = (assignmentId: string) => assignmentId.slice(0, assignmentId.indexOf('/'));

async function outlineOf(
  outlines: OutlineStoreInterface,
  bookSlug: string,
): Promise<CourseworkOutline> {
  const outline = await outlines.load(bookSlug);
  if (!outline) {
    throw new Error(`${bookSlug}: no outline yet; run arcadia coursework ${bookSlug} first`);
  }
  return outline;
}

async function definedIds(courses: CourseStoreInterface, bookSlug: string): Promise<Set<string>> {
  const course = await courses.load(bookSlug);
  return new Set(course?.assignments.map((a) => a.id));
}

/** A quiz as course.yaml holds it, as a draft. */
export function draftOf(key: AssignmentKey): QuizDraft {
  const quiz: QuizDraft = {
    kind: 'quiz',
    title: key.title,
    hours: key.hours,
    questions: key.questions.map(({ prompt, choices, answer, quote }) => ({
      prompt,
      choices: [...choices],
      answer,
      quote,
    })),
  };
  return key.scenario === undefined ? quiz : { ...quiz, scenario: key.scenario };
}

/**
 * What a unit's quiz quotes are checked against: its lessons in the unit's order, an id with no
 * lesson skipped. A pilcrow line keeps them apart, so a quote cannot run from the end of one
 * lesson into the start of the next.
 */
export const LESSON_BREAK = '\n\n¶\n\n';

export function unitText(lessons: readonly LessonText[], ids: readonly string[]): string {
  const bodies = new Map(lessons.map((l) => [l.lessonId, l.body]));
  return ids.flatMap((id) => bodies.get(id) ?? []).join(LESSON_BREAK);
}

/** The prompts of the practice checks of the unit's lessons, reviewed or not, in lesson order. */
export function unitPracticePrompts(
  practice: readonly LessonPracticeChecks[],
  ids: readonly string[],
): string[] {
  const mine = new Set(ids);
  return practice.filter((p) => mine.has(p.lessonId)).flatMap((p) => p.checks.map((c) => c.prompt));
}

/**
 * The outline stage's one item, until an outline or any coursework exists. Its lessons come in
 * `source` order, which must be the order of the facts' lessonIds (both read the same manifest).
 */
export class OutlineSource implements LessonSourceInterface {
  constructor(
    private readonly source: LessonSourceInterface,
    private readonly summaries: LessonSummariesInterface,
    private readonly outlines: OutlineStoreInterface,
    private readonly courses: CourseStoreInterface,
  ) {}

  async lessons(bookSlug: string): Promise<LessonText[]> {
    if (await this.outlines.load(bookSlug)) return [];
    if ((await definedIds(this.courses, bookSlug)).size > 0) return [];
    const summaries = await this.summaries.summaries(bookSlug);
    const lines: string[] = [];
    let chapter: string | undefined;
    for (const lesson of await this.source.lessons(bookSlug)) {
      if (lesson.chapter !== undefined && lesson.chapter !== chapter) {
        chapter = lesson.chapter;
        lines.push('', `## ${chapter}`, '');
      }
      const summary = summaries.get(lesson.lessonId);
      lines.push(
        `- ${lesson.lessonId}: ${lesson.title}${summary === undefined ? '' : ` — ${summary}`}`,
      );
    }
    return [{ lessonId: outlineItemId(bookSlug), title: bookSlug, body: lines.join('\n').trim() }];
  }
}

export class OutlineDraftKind implements DraftKindInterface<CourseworkOutline> {
  constructor(
    private readonly outlines: OutlineStoreInterface,
    private readonly facts: OutlineFactsSource,
    private readonly policy: OutlinePolicyInterface = new OutlinePolicy(),
  ) {}

  async done(bookSlug: string): Promise<ReadonlySet<string>> {
    return new Set((await this.outlines.load(bookSlug)) ? [outlineItemId(bookSlug)] : []);
  }

  async problems(lesson: LessonText, outline: CourseworkOutline): Promise<string[]> {
    const bookSlug = lesson.lessonId.slice(0, -OUTLINE.length);
    return this.policy.problems(outline, await this.facts(bookSlug));
  }

  save(bookSlug: string, _id: string, outline: CourseworkOutline): Promise<void> {
    return this.outlines.save(bookSlug, outline);
  }
}

export class DraftOutline extends DraftBook<CourseworkOutline> {
  constructor(
    lessons: LessonSourceInterface,
    summaries: LessonSummariesInterface,
    outlines: OutlineStoreInterface,
    courses: CourseStoreInterface,
    cache: EnrichCacheInterface<CourseworkOutline>,
    enricher: EnricherInterface<CourseworkOutline>,
    facts: OutlineFactsSource,
    policy: OutlinePolicyInterface = new OutlinePolicy(),
  ) {
    super(
      new OutlineSource(lessons, summaries, outlines, courses),
      new OutlineDraftKind(outlines, facts, policy),
      cache,
      enricher,
    );
  }
}

/**
 * One item per outlined assignment, in week order; QuizDraftKind.done leaves out the ones
 * course.yaml settles. An outline that OutlinePolicy refuses (one the author edited by hand) stops the
 * run before any spending.
 */
export class AssignmentSource implements LessonSourceInterface {
  constructor(
    private readonly source: LessonSourceInterface,
    private readonly outlines: OutlineStoreInterface,
    private readonly policy: OutlinePolicyInterface = new OutlinePolicy(),
    private readonly facts: OutlineFactsSource,
  ) {}

  async lessons(bookSlug: string): Promise<LessonText[]> {
    const outline = await outlineOf(this.outlines, bookSlug);
    const problems = this.policy.problems(outline, await this.facts(bookSlug));
    if (problems.length > 0) {
      throw new Error(`${bookSlug}/coursework-outline.yaml: ${problems.join('; ')}`);
    }
    const all = await this.source.lessons(bookSlug);
    return outline.units.map((unit) => {
      const { assignment } = unit;
      const body = [`unit: ${unit.title}`, `brief: ${assignment.brief}`];
      const mine = new Set(unit.lessons);
      for (const lesson of all.filter((l) => mine.has(l.lessonId))) {
        body.push('', `## ${lesson.title}`, '', lesson.body);
      }
      const context = outline.units
        .filter((other) => other !== unit)
        .map((other) => `Week ${String(other.week)}, ${other.title}: ${other.assignment.brief}`);
      return {
        lessonId: assignment.id,
        title: assignment.title,
        body: body.join('\n'),
        context: context.join('\n'),
      };
    });
  }
}

/**
 * A quiz is checked against the lessons of the unit it belongs to in the outline, and nothing
 * else: their text and their practice checks' prompts. A fresh draft, and an unreviewed one
 * course.yaml already holds, alike.
 */
export class QuizDraftKind implements DraftKindInterface<QuizDraft> {
  constructor(
    private readonly lessons: LessonSourceInterface,
    private readonly practice: LessonPracticeSourceInterface,
    private readonly courses: CourseStoreInterface,
    private readonly outlines: OutlineStoreInterface,
    private readonly policy: QuizPolicyInterface = new QuizPolicy(),
  ) {}

  /** Reviewed quizzes, and unreviewed ones that still pass QuizPolicy. */
  async done(bookSlug: string): Promise<ReadonlySet<string>> {
    const settled = new Set<string>();
    for (const key of (await this.courses.load(bookSlug))?.assignments ?? []) {
      if (key.reviewed || (await this.#check(bookSlug, key.id, draftOf(key))).length === 0) {
        settled.add(key.id);
      }
    }
    return settled;
  }

  problems(lesson: LessonText, draft: QuizDraft): Promise<string[]> {
    return this.#check(bookOf(lesson.lessonId), lesson.lessonId, draft);
  }

  async #check(bookSlug: string, id: string, draft: QuizDraft): Promise<string[]> {
    const outline = await outlineOf(this.outlines, bookSlug);
    const ids = outline.units.find((u) => u.assignment.id === id)?.lessons ?? [];
    const text = unitText(await this.lessons.lessons(bookSlug), ids);
    const prompts = unitPracticePrompts(await this.practice.load(bookSlug), ids);
    return this.policy.problems(draft, text, prompts);
  }

  async save(bookSlug: string, id: string, draft: QuizDraft): Promise<void> {
    await this.courses.add(bookSlug, await outlineOf(this.outlines, bookSlug), id, draft);
  }
}

/** One quiz per outlined unit that course.yaml does not settle yet (arcadia coursework). */
export class DraftQuizzes extends DraftBook<QuizDraft> {
  constructor(
    lessons: LessonSourceInterface,
    practice: LessonPracticeSourceInterface,
    outlines: OutlineStoreInterface,
    courses: CourseStoreInterface,
    cache: EnrichCacheInterface<QuizDraft>,
    enricher: EnricherInterface<QuizDraft>,
    facts: OutlineFactsSource,
    policy: QuizPolicyInterface = new QuizPolicy(),
  ) {
    super(
      new AssignmentSource(lessons, outlines, new OutlinePolicy(), facts),
      new QuizDraftKind(lessons, practice, courses, outlines, policy),
      cache,
      enricher,
    );
  }
}
