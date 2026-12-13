import { describe, expect, it } from 'vitest';
import type { CourseworkOutline, OutlineUnit, QuizDraft } from '@arcadia/domain';
import { ReviewCoursework } from '../src/review-coursework';
import type {
  AssignmentKey,
  Course,
  CourseUnit,
} from '../src/interfaces/assignment-ports.interface';
import type {
  CourseStoreInterface,
  LessonPracticeSourceInterface,
  OutlineStoreInterface,
} from '../src/interfaces/coursework-ports.interface';
import type {
  EnrichCacheInterface,
  LessonSourceInterface,
} from '../src/interfaces/enrich-ports.interface';

const quiz = (quotes: string[], over: Partial<QuizDraft> = {}): QuizDraft => ({
  kind: 'quiz',
  title: 'Check yourself',
  hours: 0.5,
  questions: quotes.map((quote, i) => ({
    prompt: `Question ${String(i + 1)}?`,
    choices: ['A', 'B', 'C'],
    answer: i % 3,
    quote,
  })),
  ...over,
});
const six = (quote: string) => Array.from({ length: 6 }, () => quote);

/** The draft as CourseLoader hands it back: a key with its id, book and review state. */
const keyOf = (id: string, draft: QuizDraft, reviewed = false): AssignmentKey => ({
  id,
  book: 'b',
  reviewed,
  ...draft,
});

class MemoryCourses implements CourseStoreInterface {
  entries = new Map<string, { draft: QuizDraft; reviewed: boolean }>();
  units: CourseUnit[] = [];
  replaced: string[] = [];
  flips: [string, boolean][] = [];
  constructor(entries: [string, QuizDraft, boolean?][] = []) {
    for (const [id, draft, reviewed] of entries) {
      this.entries.set(id, { draft, reviewed: reviewed ?? false });
    }
  }
  load = (): Promise<Course | null> =>
    Promise.resolve(
      this.entries.size === 0
        ? null
        : {
            units: this.units,
            assignments: [...this.entries].map(([id, e]) => keyOf(id, e.draft, e.reviewed)),
          },
    );
  add = () => Promise.reject(new Error('review never adds'));
  replace = (_book: string, id: string, draft: QuizDraft) => {
    const entry = this.entries.get(id);
    if (!entry) return Promise.reject(new Error(`no assignment ${id}`));
    this.replaced.push(id);
    this.entries.set(id, { ...entry, draft });
    return Promise.resolve();
  };
  drop = (_book: string, id: string) => {
    this.entries.delete(id);
    return Promise.resolve();
  };
  setReviewed = (_book: string, id: string, reviewed: boolean) => {
    const entry = this.entries.get(id);
    if (!entry) return Promise.reject(new Error(`no assignment ${id}`));
    this.flips.push([id, reviewed]);
    this.entries.set(id, { ...entry, reviewed });
    return Promise.resolve();
  };
}

const outline: CourseworkOutline = {
  units: [
    {
      week: 1,
      title: 'Starting out',
      lessons: ['b/1', 'b/2'],
      assignment: { id: 'b/start', title: 'Start', brief: 'Start well.' },
    },
    {
      week: 2,
      title: 'Counting',
      lessons: ['b/3'],
      assignment: { id: 'b/count', title: 'Count', brief: 'Count it.' },
    },
    {
      week: 3,
      title: 'Ending',
      lessons: ['b/4'],
      assignment: { id: 'b/later', title: 'Later', brief: 'Later.' },
    },
  ],
};
const outlines = (o: CourseworkOutline | null = outline): OutlineStoreInterface => ({
  load: () => Promise.resolve(o),
  save: () => Promise.resolve(),
});
const lessons: LessonSourceInterface = {
  lessons: () =>
    Promise.resolve(
      [1, 2, 3, 4].map((n) => ({
        lessonId: `b/${String(n)}`,
        title: `Lesson ${String(n)}`,
        body: `The full text of lesson ${String(n)}.`,
      })),
    ),
};

/** practice.yaml: one check on lesson 2 (week 1) and one on lesson 4 (week 3). */
const TWO = 'What is the main point of lesson two?';
const FOUR = 'How does lesson four end the course?';
const practice: LessonPracticeSourceInterface = {
  load: () =>
    Promise.resolve([
      { lessonId: 'b/2', checks: [{ prompt: TWO }] },
      { lessonId: 'b/4', checks: [{ prompt: FOUR }] },
    ]),
};
/** The quiz with its first prompt replaced. */
const asking = (draft: QuizDraft, prompt: string): QuizDraft => ({
  ...draft,
  questions: draft.questions.map((q, i) => (i === 0 ? { ...q, prompt } : q)),
});
const COPIED =
  "question 1: its prompt copies a practice question of the unit's lessons; write a new question rather than reuse the lesson's practice question";

const start = () => quiz(six('The full text of lesson 1.'));
const count = () => quiz(six('The full text of lesson 3.'));

const setup = (
  courses = new MemoryCourses([
    ['b/start', start()],
    ['b/count', count()],
  ]),
  outlineStore = outlines(),
) => {
  const forgotten: string[] = [];
  const cache: EnrichCacheInterface<QuizDraft> = {
    get: () => Promise.resolve(null),
    put: () => Promise.resolve(),
    forget: (_book, id) => {
      forgotten.push(id);
      return Promise.resolve();
    },
  };
  const review = new ReviewCoursework(lessons, practice, courses, outlineStore, cache);
  return { review, courses, forgotten };
};

describe('ReviewCoursework', () => {
  it('queues each unreviewed quiz with its unit, brief and lesson titles', async () => {
    const courses = new MemoryCourses([
      ['b/start', start()],
      ['b/count', count(), true],
    ]);
    const { review } = setup(courses);
    expect(await review.queue('b')).toEqual([
      {
        id: 'b/start',
        unitTitle: 'Starting out',
        brief: 'Start well.',
        lessonTitles: ['Lesson 1', 'Lesson 2'],
        draft: start(),
      },
    ]);
  });

  it('queues a quiz the outline does not know with what course.yaml says', async () => {
    const scenario = quiz(six('The full text of lesson 1.'), {
      scenario: 'A learner plans a week.',
    });
    const { review } = setup(new MemoryCourses([['b/extra', scenario]]), outlines(null));
    const [item] = await review.queue('b');
    expect(item).toMatchObject({ id: 'b/extra', unitTitle: '', brief: '', lessonTitles: [] });
    expect(item?.draft).toEqual(scenario);
    expect(await setup(new MemoryCourses()).review.queue('b')).toEqual([]);
  });

  it('names by id a lesson it cannot find', async () => {
    const lost: CourseworkOutline = {
      units: [{ ...(outline.units[0] as OutlineUnit), lessons: ['b/1', 'b/9'] }],
    };
    const { review } = setup(new MemoryCourses([['b/start', start()]]), outlines(lost));
    const [item] = await review.queue('b');
    expect(item?.lessonTitles).toEqual(['Lesson 1', 'b/9']);
  });

  it("approves a quiz only when every quote is in its own unit's lessons", async () => {
    const courses = new MemoryCourses([
      ['b/later', quiz(six('The full text of lesson 4.'))],
      ['b/start', quiz(six('The full text of lesson 4.'))],
    ]);
    const { review } = setup(courses);
    expect(await review.approve('b', 'b/later')).toEqual({ ok: true });
    const refused = await review.approve('b', 'b/start');
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.problems[0]).toBe('question 1: quote is not in the lesson');
    expect(courses.flips).toEqual([['b/later', true]]);
    expect(courses.replaced).toEqual([]);
    expect(await review.approve('b', 'b/none')).toEqual({
      ok: false,
      problems: ['no such assignment'],
    });
  });

  it('approves what the screen shows, saving an edit with it', async () => {
    const { review, courses } = setup();
    expect(await review.approve('b', 'b/start', start())).toEqual({ ok: true });
    expect(courses.replaced).toEqual([]);
    const shown = quiz(six('The full text of lesson 2.'), { title: 'Start better' });
    expect(await review.approve('b', 'b/start', shown)).toEqual({ ok: true });
    expect(courses.replaced).toEqual(['b/start']);
    expect(courses.entries.get('b/start')).toEqual({ draft: shown, reviewed: true });
  });

  it('refuses a quote that runs across two lessons of the unit', async () => {
    const across = quiz([
      'The full text of lesson 1. The full text of lesson 2.',
      ...six('The full text of lesson 2.'),
    ]);
    const { review } = setup();
    expect(await review.approve('b', 'b/start', across)).toEqual({
      ok: false,
      problems: ['question 1: quote is not in the lesson'],
    });
  });

  it('takes the unit from course.yaml, where a hand-written quiz has no outline', async () => {
    const courses = new MemoryCourses([['b/hand', quiz(six('The full text of lesson 2.'))]]);
    courses.units = [
      { week: 1, title: 'Hand made', lessons: ['b/1', 'b/2'], assignments: ['b/hand'] },
    ];
    const { review } = setup(courses, outlines(null));
    const [item] = await review.queue('b');
    expect(item).toMatchObject({
      unitTitle: 'Hand made',
      brief: '',
      lessonTitles: ['Lesson 1', 'Lesson 2'],
    });
    expect(await review.approve('b', 'b/hand')).toEqual({ ok: true });
  });

  it('finds no lesson text for a quiz no unit lists', async () => {
    const { review } = setup(
      new MemoryCourses([['b/stray', quiz(six('The full text of lesson 1.'))]]),
      outlines(null),
    );
    expect(await review.approve('b', 'b/stray')).toMatchObject({ ok: false });
  });

  it('edit keeps reviewed false and refuses a failing draft with its problems', async () => {
    const courses = new MemoryCourses([['b/later', quiz(six('The full text of lesson 4.')), true]]);
    const { review } = setup(courses);
    const edited = quiz(six('The full text of lesson 4.'), { scenario: 'A learner plans a week.' });
    expect(await review.edit('b', 'b/later', edited)).toEqual({ ok: true });
    expect(courses.entries.get('b/later')).toEqual({ draft: edited, reviewed: false });
    expect(await review.edit('b', 'b/later', edited)).toEqual({ ok: true });
    expect(courses.flips).toEqual([['b/later', false]]);
    expect(
      await review.edit('b', 'b/later', quiz(six('The full text of lesson 4.').slice(0, 2))),
    ).toEqual({
      ok: false,
      problems: ['needs 6 to 12 questions, has 2'],
    });
    expect(courses.entries.get('b/later')?.draft).toEqual(edited);
    expect(await review.edit('b', 'b/none', edited)).toEqual({
      ok: false,
      problems: ['no such assignment'],
    });
  });

  it("refuses, on approve and on edit, a prompt copied from its unit's practice checks", async () => {
    const { review, courses } = setup();
    expect(
      await review.approve('b', 'b/start', asking(start(), `  ${TWO.toUpperCase()} `)),
    ).toEqual({ ok: false, problems: [COPIED] });
    expect(await review.edit('b', 'b/start', asking(start(), TWO))).toEqual({
      ok: false,
      problems: [COPIED],
    });
    expect(courses.replaced).toEqual([]);
    expect(courses.flips).toEqual([]);
    // Lesson 4 belongs to week 3, so week 1's quiz may ask its check's question.
    expect(await review.edit('b', 'b/start', asking(start(), FOUR))).toEqual({ ok: true });
    expect(await review.approve('b', 'b/start')).toEqual({ ok: true });
  });

  it('refuses a stored quiz that copies a practice check when arcadia approve approves it', async () => {
    const courses = new MemoryCourses([
      ['b/later', asking(quiz(six('The full text of lesson 4.')), FOUR)],
    ]);
    const { review } = setup(courses);
    expect(await review.approve('b', 'b/later')).toEqual({ ok: false, problems: [COPIED] });
  });

  it('drop forgets the cache entry', async () => {
    const { review, courses, forgotten } = setup();
    expect(await review.drop('b', 'b/start')).toEqual({ ok: true });
    expect(courses.entries.has('b/start')).toBe(false);
    expect(forgotten).toEqual(['b/start']);
    expect(await review.drop('b', 'b/start')).toEqual({
      ok: false,
      problems: ['no such assignment'],
    });
    expect(forgotten).toEqual(['b/start']);
  });

  it('undrafted lists outlined ids not in course.yaml', async () => {
    expect(await setup().review.undrafted('b')).toEqual(['b/later']);
    expect(await setup(new MemoryCourses()).review.undrafted('b')).toEqual([
      'b/start',
      'b/count',
      'b/later',
    ]);
    expect(await setup(undefined, outlines(null)).review.undrafted('b')).toEqual([]);
  });
});
