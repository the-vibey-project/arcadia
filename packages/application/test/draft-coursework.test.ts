import { describe, expect, it } from 'vitest';
import type {
  CourseworkOutline,
  OutlineFacts,
  OutlineUnit,
  QuizDraft,
  QuizPolicyInterface,
} from '@arcadia/domain';
import {
  AssignmentSource,
  DraftOutline,
  DraftQuizzes,
  LESSON_BREAK,
  OutlineSource,
  QuizDraftKind,
  unitText,
} from '../src/draft-coursework';
import type { AssignmentKey, Course } from '../src/interfaces/assignment-ports.interface';
import type {
  CourseStoreInterface,
  LessonPracticeSourceInterface,
  LessonSummariesInterface,
  OutlineStoreInterface,
} from '../src/interfaces/coursework-ports.interface';
import type {
  DraftOutcome,
  EnrichCacheInterface,
  EnricherInterface,
  LessonSourceInterface,
  LessonText,
} from '../src/interfaces/enrich-ports.interface';

const lessonTexts: LessonText[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  lessonId: `b/${String(n)}`,
  title: `Lesson ${String(n)}`,
  body: `The full text of lesson ${String(n)}.`,
  chapter: n <= 2 ? 'One' : 'Two',
}));
const lessons: LessonSourceInterface = { lessons: () => Promise.resolve(lessonTexts) };
const summaries: LessonSummariesInterface = {
  summaries: () =>
    Promise.resolve(new Map(lessonTexts.map((l) => [l.lessonId, `About ${l.title}.`]))),
};
/** practice.yaml: lesson 1 (unit 1) and lesson 3 (unit 2) each have a check; lesson 1 a draft one. */
const practice: LessonPracticeSourceInterface = {
  load: () =>
    Promise.resolve([
      { lessonId: 'b/1', checks: [{ prompt: 'What does the first lesson teach about rest?' }] },
      { lessonId: 'b/2', checks: [] },
      { lessonId: 'b/3', checks: [{ prompt: 'Which habit does the third lesson recommend?' }] },
    ]),
};
const facts = (book: string): Promise<OutlineFacts> =>
  Promise.resolve({ book, lessonIds: lessonTexts.map((l) => l.lessonId) });

const unit = (week: number, ids: string[], brief = `Brief ${String(week)}.`): OutlineUnit => ({
  week,
  title: `Week ${String(week)}`,
  lessons: ids,
  assignment: { id: `b/a${String(week)}`, title: `Assignment ${String(week)}`, brief },
});
const outline: CourseworkOutline = {
  units: [unit(1, ['b/1', 'b/2']), unit(2, ['b/3', 'b/4']), unit(3, ['b/5', 'b/6'])],
};

class MemoryOutlines implements OutlineStoreInterface {
  constructor(public outline: CourseworkOutline | null = null) {}
  load = () => Promise.resolve(this.outline);
  save = (_book: string, outline: CourseworkOutline) => {
    this.outline = outline;
    return Promise.resolve();
  };
}

/** A quiz as course.yaml holds it; with no draft, a reviewed one with no questions. */
const key = (id: string, draft?: QuizDraft, reviewed = draft === undefined): AssignmentKey => ({
  id,
  book: 'b',
  kind: 'quiz',
  reviewed,
  title: draft?.title ?? id,
  hours: draft?.hours ?? 1,
  questions: draft?.questions ?? [],
});

/** course.yaml: `stored` entries (an id alone is a reviewed quiz), then what drafting adds. */
class MemoryCourses implements CourseStoreInterface {
  added: { outline: CourseworkOutline; id: string; draft: QuizDraft }[] = [];
  constructor(private readonly stored: (string | AssignmentKey)[] = []) {}
  load = (): Promise<Course | null> => {
    const added = this.added.map((a) => key(a.id, a.draft, false));
    const replaced = new Set(added.map((a) => a.id));
    const stored = this.stored
      .map((s) => (typeof s === 'string' ? key(s) : s))
      .filter((s) => !replaced.has(s.id));
    const assignments = [...stored, ...added];
    return Promise.resolve(assignments.length === 0 ? null : { units: [], assignments });
  };
  add = (_book: string, outline: CourseworkOutline, id: string, draft: QuizDraft) => {
    this.added.push({ outline, id, draft });
    return Promise.resolve();
  };
  replace = () => Promise.resolve();
  drop = () => Promise.resolve();
  setReviewed = () => Promise.resolve();
}

const enricher = <D>(answer: (lesson: LessonText) => D): EnricherInterface<D> => ({
  model: 'fake',
  ready: () => Promise.resolve(),
  worstCaseMicros: () => 100,
  expectedMicros: () => 50,
  cacheKey: (lesson) => lesson.body,
  draft: (lesson): Promise<DraftOutcome<D>> =>
    Promise.resolve({ kind: 'draft', draft: answer(lesson), costMicros: 40 }),
});
const noCache = <D>(): EnrichCacheInterface<D> => ({
  get: () => Promise.resolve(null),
  put: () => Promise.resolve(),
  forget: () => Promise.resolve(),
});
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
const quiet = () => undefined;

describe('DraftOutline', () => {
  const draftOutline = (
    outlines: MemoryOutlines,
    courses: MemoryCourses,
    answer: CourseworkOutline,
  ) =>
    new DraftOutline(
      lessons,
      summaries,
      outlines,
      courses,
      noCache(),
      enricher(() => answer),
      facts,
    );

  it('drafts the outline once, then has nothing to do', async () => {
    const outlines = new MemoryOutlines();
    const drafting = draftOutline(outlines, new MemoryCourses(), outline);
    const plan = await drafting.plan('b', {});
    expect(plan.todo).toHaveLength(1);
    const report = await drafting.run(plan, cap(), quiet);
    expect(report.drafted).toEqual(['b#outline']);
    expect(await outlines.load()).toEqual(outline);
    expect((await drafting.plan('b', {})).todo).toEqual([]);
  });

  it('asks for the outline with every chapter, lesson and summary', async () => {
    const plan = await draftOutline(new MemoryOutlines(), new MemoryCourses(), outline).plan(
      'b',
      {},
    );
    expect(plan.todo).toEqual([
      {
        lessonId: 'b#outline',
        title: 'b',
        body: [
          '## One',
          '',
          '- b/1: Lesson 1 — About Lesson 1.',
          '- b/2: Lesson 2 — About Lesson 2.',
          '',
          '## Two',
          '',
          '- b/3: Lesson 3 — About Lesson 3.',
          '- b/4: Lesson 4 — About Lesson 4.',
          '- b/5: Lesson 5 — About Lesson 5.',
          '- b/6: Lesson 6 — About Lesson 6.',
        ].join('\n'),
      },
    ]);
  });

  it('lists lessons without a chapter or a summary as they are', async () => {
    const source = new OutlineSource(
      { lessons: () => Promise.resolve([{ lessonId: 'b/1', title: 'Only', body: 'x' }]) },
      { summaries: () => Promise.resolve(new Map()) },
      new MemoryOutlines(),
      new MemoryCourses(),
    );
    expect((await source.lessons('b'))[0]?.body).toBe('- b/1: Only');
  });

  it('drafts no outline for a book whose course.yaml already has coursework', async () => {
    const drafting = draftOutline(new MemoryOutlines(), new MemoryCourses(['b/old']), outline);
    expect((await drafting.plan('b', {})).todo).toEqual([]);
  });

  it('refuses an outline that fails OutlinePolicy', async () => {
    const outlines = new MemoryOutlines();
    const twoUnits: CourseworkOutline = {
      units: [unit(1, ['b/1', 'b/2', 'b/3']), unit(2, ['b/4', 'b/5', 'b/6'])],
    };
    const drafting = draftOutline(outlines, new MemoryCourses(), twoUnits);
    const report = await drafting.run(await drafting.plan('b', {}), cap(), quiet);
    expect(report.failed[0]?.reason).toContain('needs 3 to 5 units');
    expect(outlines.outline).toBeNull();
  });
});

/** A quiz whose questions quote `quotes`, one each, with the answers spread over A to D. */
const quiz = (quotes: string[], over: Partial<QuizDraft> = {}): QuizDraft => ({
  kind: 'quiz',
  title: 'Quiz',
  hours: 0.5,
  questions: quotes.map((quote, i) => ({
    prompt: `Question ${String(i + 1)}?`,
    choices: ['A', 'B', 'C', 'D'],
    answer: i % 4,
    quote,
  })),
  ...over,
});
const unitOne = ['The full text of lesson 1.', 'The full text of lesson 2.'];
const sixFrom = (quotes: string[]) => [...quotes, ...quotes, ...quotes].slice(0, 6);

const draftQuizzes = (
  outlines: MemoryOutlines,
  courses: MemoryCourses,
  answer: (lesson: LessonText) => QuizDraft,
  policy?: QuizPolicyInterface,
) =>
  new DraftQuizzes(
    lessons,
    practice,
    outlines,
    courses,
    noCache(),
    enricher(answer),
    facts,
    policy,
  );

describe('AssignmentSource', () => {
  it('plans one item per outlined assignment that course.yaml does not settle', async () => {
    const drafting = draftQuizzes(new MemoryOutlines(outline), new MemoryCourses(['b/a2']), () =>
      quiz([]),
    );
    const plan = await drafting.plan('b', {});
    expect(plan.todo.map((l) => l.lessonId)).toEqual(['b/a1', 'b/a3']);
    expect(plan.todo[0]).toEqual({
      lessonId: 'b/a1',
      title: 'Assignment 1',
      body: [
        'unit: Week 1',
        'brief: Brief 1.',
        '',
        '## Lesson 1',
        '',
        'The full text of lesson 1.',
        '',
        '## Lesson 2',
        '',
        'The full text of lesson 2.',
      ].join('\n'),
      context: ['Week 2, Week 2: Brief 2.', 'Week 3, Week 3: Brief 3.'].join('\n'),
    });
  });

  it("an assignment's cache key ignores the other units", async () => {
    const source = (o: CourseworkOutline) =>
      new AssignmentSource(lessons, new MemoryOutlines(o), undefined, facts);
    const edited: CourseworkOutline = {
      units: outline.units.map((u) => (u.week === 2 ? unit(2, ['b/3', 'b/4'], 'A new brief.') : u)),
    };
    const [before] = await source(outline).lessons('b');
    const [after] = await source(edited).lessons('b');
    const fake = enricher(() => quiz([]));
    expect(after?.body).toBe(before?.body);
    expect(fake.cacheKey(after as LessonText)).toBe(fake.cacheKey(before as LessonText));
    expect(after?.context).not.toBe(before?.context);
  });

  it('refuses a hand-edited outline before any spending', async () => {
    const missing: CourseworkOutline = {
      units: outline.units.map((u) => (u.week === 2 ? unit(2, ['b/3']) : u)),
    };
    const drafting = draftQuizzes(new MemoryOutlines(missing), new MemoryCourses(), () => quiz([]));
    await expect(drafting.plan('b', {})).rejects.toThrow(
      'b/coursework-outline.yaml: b/4 is in no unit',
    );
  });

  it('asks for the outline first', async () => {
    const drafting = draftQuizzes(new MemoryOutlines(), new MemoryCourses(), () => quiz([]));
    await expect(drafting.plan('b', {})).rejects.toThrow(
      'b: no outline yet; run arcadia coursework b first',
    );
  });
});

describe('unitText', () => {
  it("joins the unit's lessons in its order, each kept apart, and skips an unknown id", () => {
    expect(LESSON_BREAK).toBe('\n\n¶\n\n');
    expect(unitText(lessonTexts, ['b/2', 'b/9', 'b/1'])).toBe(
      'The full text of lesson 2.\n\n¶\n\nThe full text of lesson 1.',
    );
    expect(unitText(lessonTexts, [])).toBe('');
  });
});

describe('DraftQuizzes', () => {
  it("checks each quiz against its own unit's lessons and writes it at once", async () => {
    const courses = new MemoryCourses();
    const answer = (lesson: LessonText) =>
      lesson.lessonId === 'b/a1'
        ? quiz(sixFrom(unitOne))
        : quiz(sixFrom(['The full text of lesson 1.'])); // b/a2 and b/a3 quote another unit
    const drafting = draftQuizzes(new MemoryOutlines(outline), courses, answer);
    const report = await drafting.run(await drafting.plan('b', {}), cap(), quiet);
    expect(report.drafted).toEqual(['b/a1']);
    expect(report.failed.map((f) => f.lessonId)).toEqual(['b/a2', 'b/a3']);
    expect(report.failed[0]?.reason).toContain('question 1: quote is not in the lesson');
    expect(courses.added).toEqual([{ outline, id: 'b/a1', draft: quiz(sixFrom(unitOne)) }]);
  });

  it('refuses a quote that runs across two lessons', async () => {
    const courses = new MemoryCourses();
    const across = 'The full text of lesson 1. The full text of lesson 2.';
    const drafting = draftQuizzes(new MemoryOutlines(outline), courses, () =>
      quiz([across, ...sixFrom(unitOne).slice(1)]),
    );
    const report = await drafting.run(await drafting.plan('b', { only: ['b/a1'] }), cap(), quiet);
    expect(report.failed).toEqual([
      { lessonId: 'b/a1', reason: 'question 1: quote is not in the lesson' },
    ]);
    expect(courses.added).toEqual([]);
  });

  it("gives the policy the draft, the unit text and its lessons' practice prompts", async () => {
    const seen: [QuizDraft, string, readonly string[]][] = [];
    const policy: QuizPolicyInterface = {
      problems: (draft, text, prompts) => {
        seen.push([draft, text, prompts]);
        return [];
      },
    };
    const drafting = draftQuizzes(
      new MemoryOutlines(outline),
      new MemoryCourses(),
      () => quiz([]),
      policy,
    );
    const report = await drafting.run(await drafting.plan('b', { only: ['b/a2'] }), cap(), quiet);
    expect(report.drafted).toEqual(['b/a2']);
    expect(seen).toEqual([
      [
        quiz([]),
        'The full text of lesson 3.\n\n¶\n\nThe full text of lesson 4.',
        ['Which habit does the third lesson recommend?'],
      ],
    ]);
  });

  it("refuses a prompt copied from a practice check of the unit's lessons, and only those", async () => {
    const courses = new MemoryCourses();
    /** Unit 1's quiz, its second prompt taken from a practice check. */
    const copying = (prompt: string): QuizDraft => {
      const sound = quiz(sixFrom(unitOne));
      return {
        ...sound,
        questions: sound.questions.map((q, i) => (i === 1 ? { ...q, prompt } : q)),
      };
    };
    const own = draftQuizzes(new MemoryOutlines(outline), courses, () =>
      copying('What does the FIRST lesson teach about rest?'),
    );
    const report = await own.run(await own.plan('b', { only: ['b/a1'] }), cap(), quiet);
    expect(report.failed).toEqual([
      {
        lessonId: 'b/a1',
        reason:
          "question 2: its prompt copies a practice question of the unit's lessons; write a new question rather than reuse the lesson's practice question",
      },
    ]);
    // Lesson 3's check belongs to unit 2: unit 1's quiz may ask it.
    const other = draftQuizzes(new MemoryOutlines(outline), courses, () =>
      copying('Which habit does the third lesson recommend?'),
    );
    const fine = await other.run(await other.plan('b', { only: ['b/a1'] }), cap(), quiet);
    expect(fine.drafted).toEqual(['b/a1']);
  });

  describe('an unreviewed quiz in course.yaml', () => {
    // Unit 1 quotes only unit 1's lessons; unit 2's text is lessons 3 and 4.
    const passing = quiz(sixFrom(unitOne), { title: 'Passing' });
    const failing = quiz(sixFrom(unitOne), { title: 'Failing' });
    const unitTwo = ['The full text of lesson 3.', 'The full text of lesson 4.'];
    const stored = () =>
      new MemoryCourses([key('b/a1', passing, false), key('b/a2', failing, false), 'b/a3']);

    it('is redrafted only when it fails QuizPolicy against its unit, and a reviewed one never', async () => {
      const courses = stored();
      const asked: string[] = [];
      const drafting = draftQuizzes(new MemoryOutlines(outline), courses, (lesson) => {
        asked.push(lesson.lessonId);
        return quiz(sixFrom(unitTwo));
      });
      const plan = await drafting.plan('b', {});
      // b/a1 passes and b/a3 is reviewed (with no questions at all): neither is drafted or priced.
      expect(plan.todo.map((l) => l.lessonId)).toEqual(['b/a2']);
      expect(plan.expectedMicros).toBe(50);
      expect(plan.worstCaseMicros).toBe(100);
      const report = await drafting.run(plan, cap(), quiet);
      expect(report.drafted).toEqual(['b/a2']);
      expect(asked).toEqual(['b/a2']);
      expect(courses.added).toEqual([{ outline, id: 'b/a2', draft: quiz(sixFrom(unitTwo)) }]);
      const after = await courses.load();
      expect(after?.assignments.map((a) => [a.id, a.title, a.reviewed])).toEqual([
        ['b/a1', 'Passing', false],
        ['b/a3', 'b/a3', true],
        ['b/a2', 'Quiz', false],
      ]);
      expect((await drafting.plan('b', {})).todo).toEqual([]);
    });

    it('is checked as course.yaml holds it, against its own unit and the current policy', async () => {
      const seen: [QuizDraft, string, readonly string[]][] = [];
      const policy: QuizPolicyInterface = {
        problems: (draft, text, prompts) => {
          seen.push([draft, text, prompts]);
          return draft.title === 'Failing' ? ['too long'] : [];
        },
      };
      const kind = new QuizDraftKind(
        lessons,
        practice,
        stored(),
        new MemoryOutlines(outline),
        policy,
      );
      expect([...(await kind.done('b'))].sort()).toEqual(['b/a1', 'b/a3']);
      expect(seen).toEqual([
        [
          passing,
          'The full text of lesson 1.\n\n¶\n\nThe full text of lesson 2.',
          ['What does the first lesson teach about rest?'],
        ],
        [
          failing,
          'The full text of lesson 3.\n\n¶\n\nThe full text of lesson 4.',
          ['Which habit does the third lesson recommend?'],
        ],
      ]);
    });

    it("is redrafted when it copies a practice check of its unit's lessons", async () => {
      const copied = quiz(sixFrom(unitOne), { title: 'Copied' });
      copied.questions[0] = {
        ...(copied.questions[0] as QuizDraft['questions'][number]),
        prompt: 'what does the first lesson teach about rest?',
      };
      const drafting = draftQuizzes(
        new MemoryOutlines(outline),
        new MemoryCourses([key('b/a1', copied, false), 'b/a2', 'b/a3']),
        () => quiz(sixFrom(unitOne)),
      );
      expect((await drafting.plan('b', {})).todo.map((l) => l.lessonId)).toEqual(['b/a1']);
    });

    it('keeps its old entry when the redraft fails too', async () => {
      const courses = stored();
      const drafting = draftQuizzes(new MemoryOutlines(outline), courses, () =>
        quiz(sixFrom(unitOne)),
      );
      const report = await drafting.run(await drafting.plan('b', {}), cap(), quiet);
      expect(report.failed.map((f) => f.lessonId)).toEqual(['b/a2']);
      expect(courses.added).toEqual([]);
      expect((await courses.load())?.assignments.find((a) => a.id === 'b/a2')?.title).toBe(
        'Failing',
      );
    });
  });

  it('finds no lesson text for an id the outline no longer has', async () => {
    const kind = new QuizDraftKind(
      lessons,
      practice,
      new MemoryCourses(),
      new MemoryOutlines(outline),
    );
    const lesson = { lessonId: 'b/gone', title: 'Gone', body: '' };
    expect(await kind.problems(lesson, quiz(sixFrom(unitOne)))).toContain(
      'question 1: quote is not in the lesson',
    );
    expect([...(await kind.done('b'))]).toEqual([]);
  });
});
