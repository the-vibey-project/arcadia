// arcadia coursework and arcadia approve end to end: fake models, the real file adapters, on a temp
// copy of a small book whose manifest lists its chapters and lessons out of order (readers sort
// them by index). Every outlined assignment is drafted as a quiz.
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DraftOutcome, EnricherInterface, LessonText } from '@arcadia/application';
import type { CourseworkOutline, QuizDraft } from '@arcadia/domain';
import { isGradedCourse } from '@arcadia/application';
import { QuizPolicy } from '@arcadia/domain';
import { CourseLoader, YamlCourseStore, YamlOutlineStore } from '@arcadia/infrastructure';
import { LearnCli } from '../src/arcadia-cli';

const fixture = join(import.meta.dirname, 'fixtures/coursework');
const LESSONS = [
  'b/basics/start',
  'b/basics/terms',
  'b/middle/loops',
  'b/middle/lists',
  'b/end/tests',
  'b/end/done',
];

class FakeEnricher<D> implements EnricherInterface<D> {
  calls = 0;
  seen: LessonText[] = [];
  notReady: string | undefined;
  constructor(
    readonly model: string,
    public answer: (lesson: LessonText) => D,
    private readonly worst = 400_000,
  ) {}
  ready(): Promise<void> {
    return this.notReady ? Promise.reject(new Error(this.notReady)) : Promise.resolve();
  }
  worstCaseMicros(): number {
    return this.worst;
  }
  expectedMicros(): number {
    return 50_000;
  }
  cacheKey(lesson: LessonText): string {
    return `${this.model}:${lesson.body}`;
  }
  draft(lesson: LessonText): Promise<DraftOutcome<D>> {
    this.calls++;
    this.seen.push(lesson);
    return Promise.resolve({ kind: 'draft', draft: this.answer(lesson), costMicros: 30_000 });
  }
}

/** One unit per chapter, lessons in the order the message lists them. */
const outlineFrom = (lesson: LessonText): CourseworkOutline => {
  const chapters: string[][] = [];
  for (const line of lesson.body.split('\n')) {
    if (line.startsWith('## ')) chapters.push([]);
    const id = /^- ([^:]+):/.exec(line)?.[1];
    if (id !== undefined) chapters.at(-1)?.push(id);
  }
  return {
    units: chapters.map((lessons, i) => ({
      week: i + 1,
      title: `Week ${String(i + 1)}`,
      lessons,
      assignment: {
        id: `b/week-${String(i + 1)}`,
        title: `Assignment ${String(i + 1)}`,
        brief: `Do week ${String(i + 1)}.`,
      },
    })),
  };
};

/** Five weeks over the six lessons: the first two lessons, then one lesson a week. */
const fiveWeeks = (): CourseworkOutline => ({
  units: [
    ['b/basics/start', 'b/basics/terms'],
    ['b/middle/loops'],
    ['b/middle/lists'],
    ['b/end/tests'],
    ['b/end/done'],
  ].map((lessons, i) => ({
    week: i + 1,
    title: `Week ${String(i + 1)}`,
    lessons,
    assignment: {
      id: `b/week-${String(i + 1)}`,
      title: `Assignment ${String(i + 1)}`,
      brief: `Do week ${String(i + 1)}.`,
    },
  })),
});

/** Six questions quoting `quotes` in turn, the right answers spread over the four choices. */
const quiz = (title: string, quotes: string[]): QuizDraft => ({
  kind: 'quiz',
  title,
  hours: 0.5,
  questions: Array.from({ length: 6 }, (_, i) => ({
    prompt: `Question ${String(i + 1)}?`,
    choices: ['One', 'Two', 'Three', 'Four'],
    answer: i % 4,
    quote: quotes[i % quotes.length] ?? '',
  })),
});
/** A quiz on the unit in the message: each fixture lesson says "The <name> lesson says one thing." */
const quizFrom = (lesson: LessonText): QuizDraft =>
  quiz(
    lesson.title,
    lesson.body.split('\n').filter((line) => /^The \w+ lesson says one thing\.$/.test(line)),
  );

const setup = async () => {
  const repo = await mkdtemp(join(tmpdir(), 'learn-coursework-'));
  await cp(fixture, repo, { recursive: true });
  const outlines = new FakeEnricher('fake-outline', outlineFrom);
  const quizzes = new FakeEnricher('fake-quiz', quizFrom);
  const lines: string[] = [];
  const routes: string[] = [];
  const cli = new LearnCli(
    repo,
    {},
    { log: (l) => lines.push(l), error: (l) => lines.push(`ERR ${l}`) },
    {
      outlineEnricher: (_model, via) => {
        routes.push(`outline ${via}`);
        return outlines;
      },
      quizEnricher: (_model, via) => {
        routes.push(`quiz ${via}`);
        return quizzes;
      },
    },
  );
  const sources = join(repo, 'content/sources');
  const exists = (path: string) =>
    access(join(sources, 'b', path)).then(
      () => true,
      () => false,
    );
  return { repo, sources, cli, lines, routes, outlines, quizzes, exists };
};

/** Drafts the outline, then every quiz. */
const drafted = async (cli: LearnCli) => {
  expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
  expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
};

describe('arcadia coursework', () => {
  it('prints the outline estimate and spends nothing without --yes', async () => {
    const { cli, lines, outlines, routes } = await setup();
    expect(await cli.main(['coursework', 'b', '--via', 'api'])).toBe(0);
    expect(lines).toEqual([
      'b: 1 item to draft (0 cached) with fake-outline',
      '  expected ~$0.05, at most $0.40; cap $5.00',
      '  re-run with --yes to spend',
    ]);
    expect(outlines.calls).toBe(0);
    expect(routes).toEqual(['outline api']);
  });

  it('drafts the outline with --yes, prints it, and stops', async () => {
    const { cli, lines, outlines, quizzes, exists, sources } = await setup();
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(outlines.calls).toBe(1);
    expect(quizzes.calls).toBe(0);
    expect(await exists('coursework-outline.yaml')).toBe(true);
    expect(await exists('coursework-outline-cache.json')).toBe(true);
    expect(await exists('course.yaml')).toBe(false);
    // No book is a code book any more: the message starts with the first chapter.
    expect(outlines.seen[0]?.body.split('\n')[0]).toBe('## Basics');
    const outline = await readFile(join(sources, 'b/coursework-outline.yaml'), 'utf8');
    expect(outline).toContain('contract: arcadia.coursework-outline/v2');
    expect(outline).not.toContain('kind');
    expect([...outline.matchAll(/b\/(?:basics|middle|end)\/\w+/g)].map((m) => m[0])).toEqual(
      LESSONS,
    );
    expect(lines.slice(-6)).toEqual([
      '✔ b: drafted 1, reused 0, failed 0, skipped 0; spent $0.03 of $5.00',
      'Outline drafted in content/sources/b/coursework-outline.yaml:',
      '  week 1, Week 1: b/week-1 Assignment 1 — Do week 1.',
      '  week 2, Week 2: b/week-2 Assignment 2 — Do week 2.',
      '  week 3, Week 3: b/week-3 Assignment 3 — Do week 3.',
      'Edit it if you like, then run again to draft the quizzes.',
    ]);
  });

  it('drafts a quiz per unit on the next run, checked against its own lessons', async () => {
    const { cli, lines, quizzes, routes, sources, exists } = await setup();
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    lines.length = 0;
    expect(await cli.main(['coursework', 'b', '--via', 'api'])).toBe(0);
    expect(lines[0]).toBe('b: 3 quizzes to draft (0 cached) with fake-quiz');
    expect(routes.at(-1)).toBe('quiz api');
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(quizzes.calls).toBe(3);
    expect(quizzes.seen[1]?.body.split('\n').slice(0, 2)).toEqual([
      'unit: Week 2',
      'brief: Do week 2.',
    ]);
    const course = await new CourseLoader(sources).load('b');
    expect(course?.assignments.map((a) => [a.id, a.kind, a.reviewed])).toEqual([
      ['b/week-1', 'quiz', false],
      ['b/week-2', 'quiz', false],
      ['b/week-3', 'quiz', false],
    ]);
    expect(await exists('quiz-cache.json')).toBe(true);
    expect(await exists('coursework-cache.json')).toBe(false);
    expect(lines.at(-1)).toBe(
      '✔ b: drafted 3, reused 0, failed 0, skipped 0; spent $0.09 of $5.00',
    );
    expect(await cli.main(['coursework', 'b'])).toBe(0);
    expect(lines.at(-1)).toBe('b: nothing to draft');
  });

  it('checks the sign-in before the first call', async () => {
    const { cli, lines, outlines, exists } = await setup();
    outlines.notReady = 'Claude Code is not signed in: run `claude auth login`';
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(1);
    expect(lines.at(-1)).toBe('ERR Claude Code is not signed in: run `claude auth login`');
    expect(outlines.calls).toBe(0);
    expect(await exists('coursework-outline.yaml')).toBe(false);
  });

  it("refuses a cap below one quiz's worst case", async () => {
    const { cli, lines, quizzes } = await setup();
    expect(await cli.main(['coursework', 'b', '--yes', '--max-usd', '0.1'])).toBe(1);
    expect(lines.at(-1)).toBe(
      'ERR cap $0.10 is below one item’s worst case ($0.40); raise --max-usd',
    );
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(await cli.main(['coursework', 'b', '--yes', '--max-usd', '0.1'])).toBe(1);
    expect(lines.at(-1)).toBe(
      'ERR cap $0.10 is below one quiz’s worst case ($0.40); raise --max-usd',
    );
    expect(quizzes.calls).toBe(0);
  });

  it('does nothing for a book whose course.yaml already has coursework', async () => {
    const { cli, lines, sources, outlines, quizzes } = await setup();
    await drafted(cli);
    await rm(join(sources, 'b/coursework-outline.yaml'));
    lines.length = 0;
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(lines).toEqual(['b: course.yaml already has coursework; nothing to draft']);
    expect([outlines.calls, quizzes.calls]).toEqual([1, 3]);
  });

  it('drafts quizzes from a v1 outline, whose kinds it ignores', async () => {
    const { cli, quizzes, sources } = await setup();
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    const path = join(sources, 'b/coursework-outline.yaml');
    const v2 = await readFile(path, 'utf8');
    await writeFile(
      path,
      v2.replace('/v2', '/v1').replace(/^( +)(title: Assignment \d)/gm, '$1kind: code\n$1$2'),
    );
    expect(await readFile(path, 'utf8')).toContain('kind: code');
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(quizzes.calls).toBe(3);
  });

  it('reads no old cache as quizzes, and drafts past the outline cache an older run left', async () => {
    const { cli, lines, outlines, quizzes, sources } = await setup();
    // What the essay drafts left behind: a cache of written work, and outline drafts with kinds.
    const old = JSON.stringify({
      contract: 'arcadia.enrich-cache/v1',
      entries: { 'b/week-1': { key: 'old', draft: { kind: 'written', title: 'Essay' } } },
    });
    await writeFile(join(sources, 'b/coursework-cache.json'), old);
    const unit = {
      week: 1,
      title: 'Old',
      lessons: LESSONS,
      assignment: { id: 'b/old', kind: 'written', title: 'Old', brief: 'Old.' },
    };
    await writeFile(
      join(sources, 'b/coursework-outline-cache.json'),
      JSON.stringify({
        contract: 'arcadia.enrich-cache/v1',
        entries: { 'b#outline': { key: 'outline-v2 key', draft: { units: [unit] } } },
      }),
    );
    expect(await cli.main(['coursework', 'b'])).toBe(0);
    expect(lines.at(-3)).toBe('b: 1 item to draft (0 cached) with fake-outline');
    await drafted(cli);
    expect([outlines.calls, quizzes.calls]).toEqual([1, 3]);
    expect(await readFile(join(sources, 'b/coursework-cache.json'), 'utf8')).toBe(old);
    const outlineCache = await readFile(join(sources, 'b/coursework-outline-cache.json'), 'utf8');
    expect(outlineCache).not.toContain('kind');
  });

  it('redrafts an unreviewed quiz that fails the current QuizPolicy, and only that one', async () => {
    const { cli, lines, quizzes, sources } = await setup();
    await drafted(cli);
    const [week1, , week3] = quizzes.seen as [LessonText, LessonText, LessonText];
    /** The quiz with its right choice the longest in every question. */
    const giveaway = (lesson: LessonText): QuizDraft => {
      const sound = quizFrom(lesson);
      return {
        ...sound,
        title: 'Giveaway',
        questions: sound.questions.map((q) => {
          const choices = ['Wrong one', 'Wrong two', 'Wrong six', 'Wrong ten'];
          choices[q.answer] = 'The right one, and longest';
          return { ...q, choices };
        }),
      };
    };
    const store = new YamlCourseStore(sources);
    await store.replace('b', 'b/week-1', giveaway(week1));
    await store.replace('b', 'b/week-3', giveaway(week3));
    await store.setReviewed('b', 'b/week-3', true);
    // As after a prompt change: no cached draft answers the new prompt.
    await rm(join(sources, 'b/quiz-cache.json'));
    lines.length = 0;
    expect(await cli.main(['coursework', 'b'])).toBe(0);
    expect(lines[0]).toBe('b: 1 quiz to draft (0 cached) with fake-quiz');
    expect(lines[1]).toBe('  expected ~$0.05, at most $0.40; cap $5.00');
    expect(quizzes.calls).toBe(3);
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(quizzes.calls).toBe(4);
    expect(quizzes.seen[3]?.lessonId).toBe('b/week-1');
    const course = await new CourseLoader(sources).load('b');
    expect(course?.assignments.map((a) => [a.id, a.title, a.reviewed])).toEqual([
      ['b/week-1', 'Assignment 1', false],
      ['b/week-2', 'Assignment 2', false],
      ['b/week-3', 'Giveaway', true],
    ]);
    expect(await cli.main(['coursework', 'b'])).toBe(0);
    expect(lines.at(-1)).toBe('b: nothing to draft');
  });

  it('redrafts an unreviewed quiz whose right choice is the shortest too often, and only that one', async () => {
    const { cli, lines, quizzes, sources } = await setup();
    await drafted(cli);
    const [week1, , week3] = quizzes.seen as [LessonText, LessonText, LessonText];
    /** Right choice strictly the longest in none of the questions, the shortest in all of them. */
    const shortestTell = (lesson: LessonText): QuizDraft => {
      const sound = quizFrom(lesson);
      return {
        ...sound,
        title: 'Shortest',
        questions: sound.questions.map((q) => {
          const choices = [
            'Wrong choice one',
            'Wrong choice two',
            'Wrong choice six',
            'Wrong ten!!',
          ];
          choices[q.answer] = 'Right';
          return { ...q, choices };
        }),
      };
    };
    /** Passes the longest rule (never longest) and fails only the shortest rule. */
    const quizPolicy = new QuizPolicy();
    expect(quizPolicy.problems(shortestTell(week1), week1.body, [])).toEqual([
      expect.stringContaining('the right choice is the shortest in 6 of 6 questions'),
    ]);
    const store = new YamlCourseStore(sources);
    await store.replace('b', 'b/week-1', shortestTell(week1));
    await store.replace('b', 'b/week-3', shortestTell(week3));
    await store.setReviewed('b', 'b/week-3', true);
    await rm(join(sources, 'b/quiz-cache.json'));
    lines.length = 0;
    expect(await cli.main(['coursework', 'b'])).toBe(0);
    expect(lines[0]).toBe('b: 1 quiz to draft (0 cached) with fake-quiz');
    expect(quizzes.calls).toBe(3);
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(quizzes.calls).toBe(4);
    expect(quizzes.seen[3]?.lessonId).toBe('b/week-1');
    const course = await new CourseLoader(sources).load('b');
    expect(course?.assignments.map((a) => [a.id, a.title, a.reviewed])).toEqual([
      ['b/week-1', 'Assignment 1', false],
      ['b/week-2', 'Assignment 2', false],
      ['b/week-3', 'Shortest', true],
    ]);
  });

  it('arcadia check fails after a partial run, naming the week left out', async () => {
    const { cli, lines, quizzes } = await setup();
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    quizzes.answer = (l) =>
      l.lessonId === 'b/week-2' ? quiz(l.title, ['A sentence no lesson has.']) : quizFrom(l);
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(1);
    expect(lines.at(-1)).toBe(
      '✘ b: drafted 2, reused 0, failed 1, skipped 0; spent $0.12 of $5.00',
    );
    expect(await cli.main(['check'])).toBe(1);
    expect(lines.at(-1)).toBe(
      'ERR ✘ catalog: b: course.yaml has no week 2 quiz b/week-2, which coursework-outline.yaml asks for; draft it (arcadia coursework b) or the book is not graded',
    );
  });

  it('takes the flags of arcadia enrich and no others', async () => {
    const { cli, lines } = await setup();
    expect(await cli.main(['coursework'])).toBe(2);
    expect(await cli.main(['coursework', 'b', '--port', '9'])).toBe(2);
    expect(await cli.main(['coursework', 'b', '--via', 'fax'])).toBe(2);
    expect(lines.at(-1)).toMatch(/arcadia coursework <book> \[same flags as enrich\]/);
    expect(await cli.main(['coursework', 'missing'])).toBe(1);
    expect(lines.at(-1)).toMatch(/^ERR ✘ missing: /);
  });
});

describe('a skipped week', () => {
  const OK =
    '✔ catalog: 1 book(s), every path allowed, every book.yaml valid, 1 course.yaml checked';
  const missing = (week: number) =>
    `ERR ✘ catalog: b: course.yaml has no week ${String(week)} quiz b/week-${String(week)}, which coursework-outline.yaml asks for; draft it (arcadia coursework b) or the book is not graded`;
  /** What the build decides (build-content.ts): course.yaml and the outline, as the files hold them. */
  const graded = async (sources: string, outline = true) => {
    const course = await new CourseLoader(sources).load('b');
    const outlined = outline ? await new YamlOutlineStore(sources).load('b') : null;
    return course !== null && isGradedCourse(course, outlined);
  };

  it('fails arcadia check and is not graded when one of five quizzes was never written', async () => {
    const { cli, lines, outlines, quizzes, sources } = await setup();
    outlines.answer = fiveWeeks;
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    // Week 3's quiz fails QuizPolicy on the draft and on its repair, so it is never written.
    quizzes.answer = (l) =>
      l.lessonId === 'b/week-3' ? quiz(l.title, ['A sentence no lesson has.']) : quizFrom(l);
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(1);
    expect(await cli.main(['approve', 'b'])).toBe(1);
    expect(lines.at(-2)).toBe('  not drafted yet: b/week-3');
    const course = await new CourseLoader(sources).load('b');
    // Four complete, reviewed units: course.yaml alone looks like a finished course.
    expect(course?.units.map((u) => [u.week, u.assignments])).toEqual([
      [1, ['b/week-1']],
      [2, ['b/week-2']],
      [4, ['b/week-4']],
      [5, ['b/week-5']],
    ]);
    expect(course?.assignments.every((a) => a.reviewed)).toBe(true);
    expect(await graded(sources, false)).toBe(true);
    expect(await cli.main(['check'])).toBe(1);
    expect(lines.at(-1)).toBe(missing(3));
    expect(await graded(sources)).toBe(false);
    // Drafting and approving the missing week makes it a course.
    quizzes.answer = quizFrom;
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    expect(await cli.main(['approve', 'b'])).toBe(0);
    expect(await cli.main(['check'])).toBe(0);
    expect(lines.at(-1)).toBe(OK);
    expect(await graded(sources)).toBe(true);
  });

  it('fails arcadia check and is not graded when a quiz is dropped', async () => {
    const { cli, lines, outlines, sources } = await setup();
    outlines.answer = fiveWeeks;
    await drafted(cli);
    expect(await cli.main(['approve', 'b'])).toBe(0);
    expect(await cli.main(['check'])).toBe(0);
    expect(lines.at(-1)).toBe(OK);
    expect(await graded(sources)).toBe(true);
    // As the review screen's Drop does: the entry and its unit go.
    await new YamlCourseStore(sources).drop('b', 'b/week-3');
    expect(await graded(sources, false)).toBe(true);
    expect(await cli.main(['check'])).toBe(1);
    expect(lines.at(-1)).toBe(missing(3));
    expect(await graded(sources)).toBe(false);
  });
});

describe('arcadia approve', () => {
  it("approves quizzes whose quotes are in their unit's lessons, and lists the rest", async () => {
    const { cli, lines, sources } = await setup();
    await drafted(cli);
    const store = new YamlCourseStore(sources);
    await store.drop('b', 'b/week-3');
    const stray = quiz('Assignment 2', [
      'The start lesson says one thing.',
      'The loops lesson says one thing.',
    ]);
    await store.replace('b', 'b/week-2', stray);
    lines.length = 0;
    expect(await cli.main(['approve', 'b'])).toBe(1);
    expect(lines).toEqual([
      '  kept unreviewed: assignment b/week-2: question 1: quote is not in the lesson; question 3: quote is not in the lesson; question 5: quote is not in the lesson',
      '  not drafted yet: b/week-3',
      '✘ b: approved 0 practice, 0 slide deck(s) and 1 assignment(s); 1 kept unreviewed, 1 not drafted yet',
    ]);
    await store.drop('b', 'b/week-2');
    expect(await cli.main(['coursework', 'b', '--yes'])).toBe(0);
    lines.length = 0;
    expect(await cli.main(['approve', 'b'])).toBe(0);
    expect(lines).toEqual([
      '✔ b: approved 0 practice, 0 slide deck(s) and 2 assignment(s); 0 kept unreviewed',
    ]);
    const course = await new CourseLoader(sources).load('b');
    expect(course?.assignments.every((a) => a.reviewed)).toBe(true);
  });

  it("keeps unreviewed, and redrafts, a quiz that copies a practice check of its unit's lessons", async () => {
    const { cli, lines, quizzes, sources } = await setup();
    // practice.yaml, unreviewed: one check on week 1's first lesson, one on week 3's last.
    await writeFile(
      join(sources, 'b/practice.yaml'),
      [
        'contract: arcadia.practice/v2',
        'lessons:',
        ...[
          ['b/basics/start', 'What does the start lesson say?'],
          ['b/end/done', 'What does the done lesson say?'],
        ].flatMap(([id, prompt]) => [
          `  ${String(id)}:`,
          '    reviewed: false',
          '    summary: A recap.',
          '    checks:',
          `      - { prompt: "${String(prompt)}", choices: [A, B], answer: 0, explain: A. }`,
        ]),
        '',
      ].join('\n'),
    );
    await drafted(cli);
    const [week1] = quizzes.seen as [LessonText];
    const asking = (prompt: string): QuizDraft => {
      const sound = quizFrom(week1);
      return {
        ...sound,
        questions: sound.questions.map((q, i) => (i === 1 ? { ...q, prompt } : q)),
      };
    };
    const store = new YamlCourseStore(sources);
    await store.replace('b', 'b/week-1', asking('what does the START lesson say?'));
    lines.length = 0;
    expect(await cli.main(['approve', 'b'])).toBe(1);
    expect(lines[0]).toBe(
      "  kept unreviewed: assignment b/week-1: question 2: its prompt copies a practice question of the unit's lessons; write a new question rather than reuse the lesson's practice question",
    );
    // arcadia coursework redrafts it, and only it.
    await rm(join(sources, 'b/quiz-cache.json'));
    lines.length = 0;
    expect(await cli.main(['coursework', 'b'])).toBe(0);
    expect(lines[0]).toBe('b: 1 quiz to draft (0 cached) with fake-quiz');
    // The done lesson is week 3's: week 1's quiz may ask its question.
    await store.replace('b', 'b/week-1', asking('What does the done lesson say?'));
    lines.length = 0;
    expect(await cli.main(['approve', 'b'])).toBe(0);
  });
});
