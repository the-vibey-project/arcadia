import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CourseworkOutline, OutlineUnit, QuizDraft } from '@arcadia/domain';
import { CourseLoader } from '../src/catalog/course-loader';
import { PracticeSummaries } from '../src/catalog/practice-summaries';
import { YamlOutlineStore } from '../src/catalog/yaml-outline-store';
import {
  courseworkFromYaml,
  courseworkToYaml,
  YamlCourseStore,
} from '../src/catalog/yaml-course-store';
import { FsLessonSource } from '../src/content/fs-lesson-source';
import { tempDir } from './helpers';

const outline: CourseworkOutline = {
  units: [
    {
      week: 1,
      title: 'Retrieval',
      lessons: ['b/one/a', 'b/one/b'],
      assignment: { id: 'b/explain', title: 'Explain', brief: 'Explain it.' },
    },
    {
      week: 2,
      title: 'Spacing',
      lessons: ['b/two/c'],
      assignment: { id: 'b/schedule', title: 'Schedule', brief: 'Schedule it.' },
    },
    {
      week: 3,
      title: 'Interleaving',
      lessons: ['b/three/d'],
      assignment: { id: 'b/mix', title: 'Mix', brief: 'Mix it.' },
    },
  ],
};

const quiz = (title = 'Retrieval quiz', withScenario = true): QuizDraft => ({
  kind: 'quiz',
  title,
  hours: 0.5,
  ...(withScenario ? { scenario: 'A team tests itself.' } : {}),
  questions: [1, 2, 3, 4, 5, 6].map((n) => ({
    prompt: `Question ${String(n)}?`,
    choices: ['First', 'Second', 'Third'],
    answer: n % 3,
    quote: `Quote ${String(n)}.`,
  })),
});

/** Six questions in flow style, for course.yaml files written by hand in a test. */
const flowQuestions = `[${Array.from({ length: 6 }, () => '{prompt: P, choices: [a, b], answer: 0, quote: Q}').join(', ')}]`;
/** One quiz entry in flow style, indented as an entry of `assignments`. */
const flowEntry = (id: string) =>
  `  ${id}: {kind: quiz, reviewed: false, title: T, hours: 1, questions: ${flowQuestions}}`;

const setup = async () => {
  const root = await tempDir();
  await mkdir(join(root, 'b'), { recursive: true });
  return { root, file: join(root, 'b/course.yaml'), store: new YamlCourseStore(root) };
};

const loaded = async (root: string) => {
  const course = await new CourseLoader(root).load('b');
  if (!course) throw new Error('no course');
  return course;
};

describe('YamlOutlineStore', () => {
  it('saves and loads an outline', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const store = new YamlOutlineStore(root);
    expect(await store.load('b')).toBeNull();
    await store.save('b', outline);
    expect(await store.load('b')).toEqual(outline);
    const text = await readFile(join(root, 'b/coursework-outline.yaml'), 'utf8');
    expect(text).toMatch(/^# .*arcadia -- coursework <book>/m);
    expect(text).toContain('contract: arcadia.coursework-outline/v2');
    expect(text).not.toContain('kind:');
  });

  it('reads a v1 file, whose assignments name a kind, without the kind', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const path = join(root, 'b/coursework-outline.yaml');
    const v1 = [
      'contract: arcadia.coursework-outline/v1',
      'units:',
      ...outline.units.flatMap((u, i) => [
        `  - week: ${String(u.week)}`,
        `    title: ${u.title}`,
        `    lessons: [${u.lessons.join(', ')}]`,
        '    assignment:',
        `      id: ${u.assignment.id}`,
        `      kind: ${i === 1 ? 'code' : 'written'}`,
        `      title: ${u.assignment.title}`,
        `      brief: ${u.assignment.brief}`,
      ]),
      '',
    ].join('\n');
    await writeFile(path, v1);
    const store = new YamlOutlineStore(root);
    expect(await store.load('b')).toEqual(outline);
    // A kind on a v2 file is a typo, and a v1 kind must still be one v1 knew.
    await writeFile(path, v1.replace('/v1', '/v2'));
    await expect(store.load('b')).rejects.toThrow();
    await writeFile(path, v1.replace('kind: code', 'kind: essay'));
    await expect(store.load('b')).rejects.toThrow();
    // Saving writes v2.
    await store.save('b', outline);
    expect(await readFile(path, 'utf8')).toContain('contract: arcadia.coursework-outline/v2');
  });

  it('surfaces a read error other than a missing file', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b/coursework-outline.yaml'), { recursive: true });
    await expect(new YamlOutlineStore(root).load('b')).rejects.toThrow(/EISDIR/);
  });

  it('refuses a file with an unknown field', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const store = new YamlOutlineStore(root);
    await store.save('b', outline);
    const path = join(root, 'b/coursework-outline.yaml');
    await writeFile(path, `${await readFile(path, 'utf8')}extra: 1\n`);
    await expect(store.load('b')).rejects.toThrow();
  });

  it('formats what it writes and refuses what the schema rejects', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const formatted = new YamlOutlineStore(root, {
      format: (text) => Promise.resolve(`${text}# formatted\n`),
    });
    await formatted.save('b', outline);
    expect(await readFile(join(root, 'b/coursework-outline.yaml'), 'utf8')).toMatch(
      /# formatted\n$/,
    );
    const broken = new YamlOutlineStore(root, { format: () => Promise.resolve('units: 3\n') });
    await expect(broken.save('b', outline)).rejects.toThrow();
    expect(await formatted.load('b')).toEqual(outline);
  });
});

describe('YamlCourseStore', () => {
  it("creates course.yaml with the contract and only the drafted assignment's unit", async () => {
    const { root, file, store } = await setup();
    expect(await store.load('b')).toBeNull();
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    const text = await readFile(file, 'utf8');
    expect(text).toMatch(/^# .*arcadia -- coursework <book>.*\n# reviewed: false/m);
    const first = await loaded(root);
    expect(first.units).toEqual([
      { week: 1, title: 'Retrieval', lessons: ['b/one/a', 'b/one/b'], assignments: ['b/explain'] },
    ]);
    expect(first.assignments.map((a) => a.id)).toEqual(['b/explain']);

    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    const second = await loaded(root);
    expect(second.units.map((u) => [u.week, u.assignments])).toEqual([
      [1, ['b/explain']],
      [2, ['b/schedule']],
    ]);
    expect(second.assignments.map((a) => a.id)).toEqual(['b/explain', 'b/schedule']);
  });

  it('inserts units in week order', async () => {
    const { root, store } = await setup();
    await store.add('b', outline, 'b/mix', quiz('Mix'));
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    const course = await loaded(root);
    expect(course.units.map((u) => u.week)).toEqual([1, 2, 3]);
    expect(course.units.map((u) => u.assignments)).toEqual([
      ['b/explain'],
      ['b/schedule'],
      ['b/mix'],
    ]);
  });

  it('keeps comments and other entries as written', async () => {
    const { root, file, store } = await setup();
    const original = [
      '# The author wrote this by hand.',
      'contract: arcadia.course/v2',
      'units:',
      '  # the first week',
      '  - week: 1',
      '    title: Retrieval',
      '    lessons: [b/one/a]',
      '    assignments: [b/explain]',
      'assignments:',
      '  # kept comment',
      '  b/explain:',
      '    kind: quiz',
      '    reviewed: true',
      '    title: Hand written',
      '    hours: 1',
      '    scenario: |',
      '      Keep this scenario',
      '      exactly as it is.',
      `    questions: ${flowQuestions}`,
      '',
    ].join('\n');
    await writeFile(file, original);
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    const text = await readFile(file, 'utf8');
    expect(text).toContain('# The author wrote this by hand.');
    expect(text).toContain('  # the first week\n  - week: 1');
    expect(text).toContain(
      `  # kept comment\n  b/explain:\n    kind: quiz\n    reviewed: true\n    title: Hand written\n    hours: 1\n    scenario: |\n      Keep this scenario\n      exactly as it is.\n    questions: ${flowQuestions}`,
    );
    const course = await loaded(root);
    expect(course.assignments.map((a) => a.id)).toEqual(['b/explain', 'b/schedule']);
    expect(course.units.map((u) => u.week)).toEqual([1, 2]);
  });

  it('stores a quiz with reviewed: false, and replaces it keeping its review state', async () => {
    const { root, file, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz());
    expect(await readFile(file, 'utf8')).toMatch(/kind: quiz\n\s+reviewed: false/);
    const [stored] = (await loaded(root)).assignments;
    expect(stored).toMatchObject({
      kind: 'quiz',
      reviewed: false,
      scenario: 'A team tests itself.',
    });
    expect(stored?.questions).toEqual(quiz().questions);
    await store.setReviewed('b', 'b/explain', true);
    await store.replace('b', 'b/explain', quiz(undefined, false));
    const [replaced] = (await loaded(root)).assignments;
    expect(replaced).toMatchObject({ kind: 'quiz', reviewed: true });
    expect(replaced && 'scenario' in replaced).toBe(false);
  });

  it('setReviewed flips only the flag', async () => {
    const { root, file, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    const before = await readFile(file, 'utf8');
    await store.setReviewed('b', 'b/schedule', true);
    const after = await readFile(file, 'utf8');
    expect(after).toBe(
      before.replace(/(b\/schedule:\n\s+kind: quiz\n\s+reviewed: )false/, '$1true'),
    );
    expect((await loaded(root)).assignments.map((a) => a.reviewed)).toEqual([false, true]);
    await expect(store.setReviewed('b', 'b/none', true)).rejects.toThrow('no assignment b/none');
    await expect(new YamlCourseStore(root).setReviewed('x', 'x/a', true)).rejects.toThrow(
      'no assignment x/a',
    );
  });

  it('replaces one entry and keeps its review state', async () => {
    const { root, file, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    await store.setReviewed('b', 'b/explain', true);
    const before = await readFile(file, 'utf8');
    await store.replace('b', 'b/explain', quiz('Explain again'));
    const course = await loaded(root);
    expect(course.assignments[0]).toMatchObject({ title: 'Explain again', reviewed: true });
    expect(course.assignments[1]).toMatchObject({ title: 'Schedule', reviewed: false });
    const after = await readFile(file, 'utf8');
    expect(after.slice(after.indexOf('b/schedule:\n    kind'))).toBe(
      before.slice(before.indexOf('b/schedule:\n    kind')),
    );
    await store.replace('b', 'b/schedule', quiz('Schedule again'));
    expect((await loaded(root)).assignments[1]).toMatchObject({ title: 'Schedule again' });
    await expect(store.replace('b', 'b/none', quiz('Schedule'))).rejects.toThrow(
      'no assignment b/none',
    );
    await expect(new YamlCourseStore(root).replace('x', 'x/a', quiz('Schedule'))).rejects.toThrow(
      'no assignment x/a',
    );
  });

  it('adding the same id again replaces the entry and lists it once', async () => {
    const { root, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    await store.add('b', outline, 'b/explain', quiz('Second try'));
    const course = await loaded(root);
    expect(course.assignments).toHaveLength(1);
    expect(course.assignments[0]).toMatchObject({ title: 'Second try' });
    expect(course.units).toEqual([
      { week: 1, title: 'Retrieval', lessons: ['b/one/a', 'b/one/b'], assignments: ['b/explain'] },
    ]);
  });

  it('refuses an id a hand-edited file lists under another week', async () => {
    const { file, store } = await setup();
    const text = `contract: arcadia.course/v2\nunits:\n  - {week: 2, title: Two, lessons: [], assignments: [b/explain]}\nassignments:\n${flowEntry('b/explain')}\n`;
    await writeFile(file, text);
    await expect(store.add('b', outline, 'b/explain', quiz('Schedule'))).rejects.toThrow(
      'b/explain is already listed under week 2',
    );
    expect(await readFile(file, 'utf8')).toBe(text);
  });

  it('refuses an id the outline does not own', async () => {
    const { file, store } = await setup();
    await expect(store.add('b', outline, 'b/other', quiz('Schedule'))).rejects.toThrow(
      'the outline has no assignment b/other',
    );
    await expect(readFile(file, 'utf8')).rejects.toThrow();
  });

  it('drops the entry and its id from its unit, and a unit left empty', async () => {
    const { root, file, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    await store.add('b', outline, 'b/mix', quiz('Mix'));
    await store.drop('b', 'b/schedule');
    let course = await loaded(root);
    expect(course.assignments.map((a) => a.id)).toEqual(['b/explain', 'b/mix']);
    expect(course.units.map((u) => u.week)).toEqual([1, 3]);
    await store.drop('b', 'b/mix');
    await store.drop('b', 'b/explain');
    course = await loaded(root);
    expect(course).toEqual({ units: [], assignments: [] });
    await expect(store.drop('b', 'b/explain')).rejects.toThrow('no assignment b/explain');
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    expect((await loaded(root)).units.map((u) => u.week)).toEqual([2]);
    expect(await readFile(file, 'utf8')).toMatch(/arcadia -- coursework/);
    await expect(new YamlCourseStore(root).drop('x', 'x/a')).rejects.toThrow('no assignment x/a');
  });

  it('takes one id out of a unit that lists others, and drops the first of several units', async () => {
    const { root, file, store } = await setup();
    await writeFile(
      file,
      [
        'contract: arcadia.course/v2',
        'units:',
        '  - week: 1',
        '    title: One',
        '    lessons: [b/one/a]',
        '    assignments:',
        '      - b/explain',
        '      - b/schedule',
        '  - week: 2',
        '    title: Two',
        '    lessons: [b/two/c]',
        '    assignments: [b/mix]',
        'assignments:',
        flowEntry('b/explain'),
        flowEntry('b/schedule'),
        flowEntry('b/mix'),
        '',
      ].join('\n'),
    );
    await store.drop('b', 'b/schedule');
    expect((await loaded(root)).units.map((u) => u.assignments)).toEqual([
      ['b/explain'],
      ['b/mix'],
    ]);
    await store.drop('b', 'b/explain');
    expect((await loaded(root)).units.map((u) => u.assignments)).toEqual([['b/mix']]);
  });

  it('lists a new assignment in the unit a hand-written file already has for its week', async () => {
    const { root, file, store } = await setup();
    await writeFile(
      file,
      'contract: arcadia.course/v2\nunits:\n  - week: 1\n    title: Mine\n    lessons: [b/one/a]\n    assignments: []\nassignments: {}\n',
    );
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    expect((await loaded(root)).units).toEqual([
      { week: 1, title: 'Mine', lessons: ['b/one/a'], assignments: ['b/explain'] },
    ]);
  });

  it('adds the keys a hand-written file lacks', async () => {
    const { root, file, store } = await setup();
    await writeFile(file, 'contract: arcadia.course/v2\n');
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    expect((await loaded(root)).units.map((u) => u.assignments)).toEqual([['b/explain']]);
  });

  it('appends after a file that does not end in a line break', async () => {
    const { root, file, store } = await setup();
    await writeFile(
      file,
      `contract: arcadia.course/v2\nunits:\n  - {week: 1, title: One, lessons: [], assignments: [b/explain]}\nassignments:\n${flowEntry('b/explain')}`,
    );
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    const course = await loaded(root);
    expect(course.units.map((u) => u.assignments)).toEqual([['b/explain'], ['b/schedule']]);
    expect(course.assignments.map((a) => a.id)).toEqual(['b/explain', 'b/schedule']);
  });

  it('appends a unit to a flow-style list when no later week exists', async () => {
    const { root, file, store } = await setup();
    await writeFile(
      file,
      'contract: arcadia.course/v2\nunits: [{week: 1, title: One, lessons: [], assignments: []}]\nassignments: {}\n',
    );
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    expect((await loaded(root)).units.map((u) => u.week)).toEqual([1, 2]);
  });

  it('drops from units written in flow style by rewriting them', async () => {
    const { root, file, store } = await setup();
    await writeFile(
      file,
      [
        'contract: arcadia.course/v2',
        'units: [{week: 1, title: One, lessons: [], assignments: [b/explain, b/schedule]}, {week: 2, title: Two, lessons: [], assignments: [b/mix]}]',
        'assignments:',
        flowEntry('b/explain'),
        flowEntry('b/schedule'),
        flowEntry('b/mix'),
        '',
      ].join('\n'),
    );
    await store.drop('b', 'b/schedule');
    expect((await loaded(root)).units.map((u) => u.assignments)).toEqual([
      ['b/explain'],
      ['b/mix'],
    ]);
    await store.drop('b', 'b/mix');
    expect((await loaded(root)).units.map((u) => u.assignments)).toEqual([['b/explain']]);
  });

  it('rewrites flow-style units to list an assignment, and inserts a unit among them', async () => {
    const { root, file, store } = await setup();
    const flowUnits =
      'contract: arcadia.course/v2\nunits: [{week: 1, title: One, lessons: [], assignments: []}, {week: 3, title: Three, lessons: [], assignments: []}]\nassignments: {}\n';
    await writeFile(file, flowUnits);
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    expect((await loaded(root)).units.map((u) => [u.week, u.assignments])).toEqual([
      [1, ['b/explain']],
      [3, []],
    ]);
    await writeFile(file, flowUnits);
    await store.add('b', outline, 'b/schedule', quiz('Schedule'));
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    expect((await loaded(root)).units.map((u) => [u.week, u.assignments])).toEqual([
      [1, ['b/explain']],
      [2, ['b/schedule']],
      [3, []],
    ]);
  });

  it('rewrites a file written in flow style rather than splicing it', async () => {
    const { root, file, store } = await setup();
    const entry = (id: string) =>
      `${id}: {kind: quiz, reviewed: false, title: T, hours: 1, questions: ${flowQuestions}}`;
    await writeFile(
      file,
      [
        'contract: arcadia.course/v2',
        'units: [{week: 1, title: One, lessons: [], assignments: [b/explain, b/schedule]}]',
        `assignments: {${entry('b/explain')}, ${entry('b/schedule')}}`,
        '',
      ].join('\n'),
    );
    await store.replace('b', 'b/schedule', quiz('Flow replaced'));
    expect((await loaded(root)).assignments.map((a) => a.title)).toEqual(['T', 'Flow replaced']);
    await store.drop('b', 'b/schedule');
    expect((await loaded(root)).assignments.map((a) => a.id)).toEqual(['b/explain']);
  });

  it('refuses to touch a arcadia.course/v1 file, which held other kinds', async () => {
    const { file, store } = await setup();
    const v1 = 'contract: arcadia.course/v1\nunits: []\nassignments: {}\n';
    await writeFile(file, v1);
    await expect(store.add('b', outline, 'b/explain', quiz())).rejects.toThrow(
      /arcadia\.course\/v1.*rewrite it as arcadia\.course\/v2/,
    );
    expect(await readFile(file, 'utf8')).toBe(v1);
  });

  it('refuses to write a file CourseFileSchema rejects, leaving it as it was', async () => {
    const { root, file, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    const before = await readFile(file, 'utf8');
    const strict = new YamlCourseStore(root, { format: () => Promise.resolve('units: 3\n') });
    await expect(strict.add('b', outline, 'b/schedule', quiz('Schedule'))).rejects.toThrow();
    const noHours = { ...quiz('Explain'), hours: 0 };
    await expect(store.replace('b', 'b/explain', noHours)).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe(before);
  });

  it('refuses a write the loader would refuse for its cross-checks', async () => {
    const { file, store } = await setup();
    await store.add('b', outline, 'b/explain', quiz());
    const before = await readFile(file, 'utf8');
    const stray: CourseworkOutline = {
      units: [
        {
          ...(outline.units[1] as OutlineUnit),
          assignment: { id: 'x/stray', title: 'S', brief: 'S.' },
        },
      ],
    };
    await expect(store.add('b', stray, 'x/stray', quiz())).rejects.toThrow(
      'x/stray is not an assignment of b',
    );
    expect(await readFile(file, 'utf8')).toBe(before);
  });

  it('formats what it writes', async () => {
    const { root, file } = await setup();
    const store = new YamlCourseStore(root, {
      format: (text) => Promise.resolve(`${text}# formatted\n`),
    });
    await store.add('b', outline, 'b/explain', quiz('Explain'));
    expect(await readFile(file, 'utf8')).toMatch(/# formatted\n$/);
  });

  it('writes one add at a time', async () => {
    const { root, store } = await setup();
    await Promise.all([
      store.add('b', outline, 'b/explain', quiz('Explain')),
      store.add('b', outline, 'b/schedule', quiz('Schedule')),
      store.add('b', outline, 'b/mix', quiz('Mix')),
    ]);
    expect((await loaded(root)).assignments).toHaveLength(3);
  });
});

describe('courseworkToYaml and courseworkFromYaml', () => {
  it('round-trips a quiz draft, with or without a scenario', () => {
    for (const draft of [quiz(), quiz(undefined, false)]) {
      const text = courseworkToYaml(draft);
      expect(text).not.toContain('reviewed');
      expect(courseworkFromYaml(text)).toEqual(draft);
    }
    expect(courseworkToYaml(quiz(undefined, false))).not.toContain('scenario');
  });

  it('throws the schema message for a bad text', () => {
    expect(() => courseworkFromYaml('kind: quiz\ntitle: Only\n')).toThrow(/hours/);
    expect(() => courseworkFromYaml('- a\n- b\n')).toThrow('map of keys');
    expect(() => courseworkFromYaml('just text')).toThrow('map of keys');
    expect(() =>
      courseworkFromYaml(courseworkToYaml(quiz()).replace('kind: quiz', 'kind: written')),
    ).toThrow();
  });
});

describe('PracticeSummaries', () => {
  it('maps each lesson to its summary, reviewed or not', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const summaries = new PracticeSummaries(root);
    expect(await summaries.summaries('b')).toEqual(new Map());
    await writeFile(
      join(root, 'b/practice.yaml'),
      [
        'contract: arcadia.practice/v1',
        'lessons:',
        '  b/one/a: { reviewed: true, summary: First, checks: [] }',
        '  b/one/b: { reviewed: false, summary: Second, checks: [] }',
        '',
      ].join('\n'),
    );
    expect(await summaries.summaries('b')).toEqual(
      new Map([
        ['b/one/a', 'First'],
        ['b/one/b', 'Second'],
      ]),
    );
  });
});

describe('FsLessonSource chapters', () => {
  it('leaves chapter out when the manifest names none', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b/lessons'), { recursive: true });
    await writeFile(join(root, 'b/lessons/1.md'), '---\ntitle: "L"\n---\n\n# L\n\nBody.\n');
    await writeFile(
      join(root, 'b/manifest.json'),
      JSON.stringify({
        chapters: [
          {
            index: 0,
            lessons: [{ id: 'b/c/l', index: 0, title: 'L', file: 'lessons/1.md' }],
          },
        ],
      }),
    );
    const [lesson] = await new FsLessonSource(root).lessons('b');
    expect(lesson).toEqual({ lessonId: 'b/c/l', title: 'L', body: 'Body.\n' });
  });

  it('gives each lesson its chapter title', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b/lessons'), { recursive: true });
    await writeFile(join(root, 'b/lessons/1.md'), '---\ntitle: "L"\n---\n\n# L\n\nBody.\n');
    await writeFile(
      join(root, 'b/manifest.json'),
      JSON.stringify({
        chapters: [
          {
            index: 0,
            title: 'Chapter heading',
            lessons: [{ id: 'b/c/l', index: 0, title: 'Lesson heading', file: 'lessons/1.md' }],
          },
        ],
      }),
    );
    expect(await new FsLessonSource(root).lessons('b')).toMatchObject([
      { lessonId: 'b/c/l', title: 'Lesson heading', chapter: 'Chapter heading' },
    ]);
  });
});
