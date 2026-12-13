import { mkdtemp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { CourseLoader } from '../src';

const fixtures = join(import.meta.dirname, 'fixtures/course');
type Doc = Record<string, unknown> & { assignments: Record<string, Record<string, unknown>> };

/** The fixture with one change, in a scratch sources folder. */
async function variant(change: (doc: Doc) => void): Promise<CourseLoader> {
  const doc = parse(await readFile(join(fixtures, 'demo/course.yaml'), 'utf8')) as Doc;
  change(doc);
  const root = await mkdtemp(join(tmpdir(), 'course-'));
  await mkdir(join(root, 'demo'));
  await writeFile(join(root, 'demo/course.yaml'), stringify(doc));
  return new CourseLoader(root);
}

describe('CourseLoader', () => {
  it('loads every quiz with its book and review state', async () => {
    const course = await new CourseLoader(fixtures).load('demo');
    expect(course?.credits).toBe(3);
    expect(course?.assignments.map((a) => [a.id, a.kind, a.book, a.reviewed])).toEqual([
      ['demo/recall-quiz', 'quiz', 'demo', true],
      ['demo/spacing-quiz', 'quiz', 'demo', false],
    ]);
  });

  it('is null for a book without a course.yaml, and has no credits unless declared', async () => {
    expect(await new CourseLoader(fixtures).load('other')).toBeNull();
    const loader = await variant((d) => {
      delete d.credits;
    });
    expect('credits' in ((await loader.load('demo')) ?? {})).toBe(false);
  });

  it('passes on a read error that is not a missing file', async () => {
    const root = await mkdtemp(join(tmpdir(), 'course-'));
    await mkdir(join(root, 'demo/course.yaml'), { recursive: true });
    await expect(new CourseLoader(root).load('demo')).rejects.toThrow(/EISDIR/);
  });

  it('refuses a arcadia.course/v1 file and says to rewrite it', async () => {
    const loader = await variant((d) => {
      d.contract = 'arcadia.course/v1';
    });
    await expect(loader.load('demo')).rejects.toThrow(
      /demo\/course\.yaml is arcadia\.course\/v1.*rewrite it as arcadia\.course\/v2/,
    );
  });

  it('rejects unknown keys, other kinds, ids outside the book and units naming nothing', async () => {
    const broken: ((d: Doc) => void)[] = [
      (d) => {
        d.extra = 1;
      },
      (d) => {
        d.contract = 'arcadia.course/v3';
      },
      (d) => {
        d.assignments['demo/essay'] = { kind: 'written', reviewed: true, title: 'E', hours: 3 };
      },
      (d) => {
        d.assignments['other/quiz'] = d.assignments['demo/recall-quiz'] as Record<string, unknown>;
      },
      (d) => {
        (d.units as { assignments: string[] }[])[0]?.assignments.push('demo/nope');
      },
    ];
    for (const change of broken) {
      await expect((await variant(change)).load('demo')).rejects.toThrow();
    }
  });

  describe('a quiz', () => {
    const question = (n: number) => ({
      prompt: `Question ${String(n)}?`,
      choices: ['First', 'Second', 'Third'],
      answer: n % 3,
      quote: `Quote ${String(n)}.`,
    });
    const quiz = (over: Record<string, unknown> = {}) => ({
      kind: 'quiz',
      reviewed: false,
      title: 'Retrieval quiz',
      hours: 0.5,
      scenario: 'A team tests itself.',
      questions: [1, 2, 3, 4, 5, 6].map(question),
      ...over,
    });
    const withQuiz = (over: Record<string, unknown> = {}) =>
      variant((d) => {
        d.assignments['demo/quiz'] = quiz(over);
      });

    it('loads with its book, id, scenario, questions and answers', async () => {
      const found = (await (await withQuiz()).load('demo'))?.assignments.at(-1);
      expect(found).toMatchObject({
        id: 'demo/quiz',
        book: 'demo',
        kind: 'quiz',
        reviewed: false,
        hours: 0.5,
        scenario: 'A team tests itself.',
      });
      expect(found?.questions).toHaveLength(6);
      expect(found?.questions[2]).toEqual(question(3));
    });

    it('needs no scenario, and has no prompt', async () => {
      const loader = await variant((d) => {
        const bare: Record<string, unknown> = quiz();
        delete bare.scenario;
        d.assignments['demo/quiz'] = bare;
      });
      const found = (await loader.load('demo'))?.assignments.at(-1);
      expect(found && 'scenario' in found).toBe(false);
      expect(found && 'prompt' in found).toBe(false);
    });

    it('refuses what the schema sees: counts, choices and keys', async () => {
      const broken = [
        { questions: [1, 2, 3, 4, 5].map(question) },
        { questions: [...Array(13).keys()].map(question) },
        { questions: [1, 2, 3, 4, 5, 6].map((n) => ({ ...question(n), choices: ['Only'] })) },
        {
          questions: [1, 2, 3, 4, 5, 6].map((n) => ({
            ...question(n),
            choices: ['a', 'b', 'c', 'd', 'e', 'f'],
          })),
        },
        { questions: [1, 2, 3, 4, 5, 6].map((n) => ({ ...question(n), answer: -1 })) },
        // An answer past the last choice: a hand edit `arcadia check` must catch.
        { questions: [1, 2, 3, 4, 5, 6].map((n) => ({ ...question(n), answer: 3 })) },
        { questions: [1, 2, 3, 4, 5, 6].map((n) => ({ ...question(n), quote: '' })) },
        { prompt: 'A quiz has no prompt.' },
        { hours: 0 },
      ];
      for (const over of broken) {
        await expect((await withQuiz(over)).load('demo')).rejects.toThrow();
      }
    });

    it('names an answer that points past its choices', async () => {
      const one = [1, 2, 3, 4, 5, 6].map((n) =>
        n === 4 ? { ...question(n), answer: 3 } : question(n),
      );
      await expect((await withQuiz({ questions: one })).load('demo')).rejects.toThrow(
        /every answer must point at a choice/,
      );
    });
  });

  it("still reads learn-demo's course.yaml", async () => {
    const course = await new CourseLoader(
      join(import.meta.dirname, '../../../content/sources'),
    ).load('learn-demo');
    expect(course?.assignments.map((a) => a.id)).toEqual([
      'learn-demo/explain-retrieval-practice',
      'learn-demo/schedule-the-next-review',
    ]);
  });
});
