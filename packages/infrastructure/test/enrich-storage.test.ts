import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LessonPractice } from '@arcadia/domain';
import { bodyOf } from '../src/content/lesson-body';
import { FsLessonSource } from '../src/content/fs-lesson-source';
import { PracticeLoader } from '../src/catalog/practice-loader';
import { YamlPracticeStore } from '../src/catalog/yaml-practice-store';
import { FsEnrichCache } from '../src/catalog/fs-enrich-cache';
import { draftFromYaml, entryToYaml } from '../src/catalog/practice-entry-yaml';
import { tempDir } from './helpers';

const lessonFile = (title: string, body: string) => `---\nid: x\n---\n\n# ${title}\n\n${body}\n`;

const entry = (lessonId: string, reviewed = false): LessonPractice => ({
  lessonId,
  reviewed,
  summary: 'Grace first.',
  checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 0, explain: 'A.' }],
  cards: [{ front: 'F', back: 'B', quote: 'Grace comes first.' }],
  exam: [
    { prompt: 'Why?', choices: ['A', 'B'], answer: 1, explain: 'B.', quote: 'Faith follows.' },
  ],
});

const V1 = `# Hand-written practice; keep this note.
contract: arcadia.practice/v1
lessons:
  b/one/start:
    reviewed: true # approved by the author
    summary: A short summary.
    checks:
      - prompt: Which?
        choices: [A, B]
        answer: 1
        explain: Because B.
`;

describe('bodyOf', () => {
  it('drops front matter and the title', () => {
    expect(bodyOf(lessonFile('Start', 'Grace comes first.'))).toBe('Grace comes first.\n');
  });
});

describe('FsLessonSource', () => {
  it('reads lessons in manifest order with the body the build sees', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b/lessons'), { recursive: true });
    await writeFile(join(root, 'b/lessons/1.md'), lessonFile('One', 'First body.'));
    await writeFile(join(root, 'b/lessons/2.md'), lessonFile('Two', 'Second body.'));
    await writeFile(join(root, 'b/lessons/3.md'), lessonFile('Three', 'Third body.'));
    await writeFile(
      join(root, 'b/manifest.json'),
      JSON.stringify({
        bookSlug: 'b',
        chapters: [
          {
            id: 'b/two',
            index: 1,
            title: 'Two',
            lessons: [{ id: 'b/two/three', index: 0, title: 'Three', file: 'lessons/3.md' }],
          },
          {
            id: 'b/one',
            index: 0,
            title: 'One',
            lessons: [
              { id: 'b/one/two', index: 1, title: 'Two', file: 'lessons/2.md' },
              { id: 'b/one/one', index: 0, title: 'One', file: 'lessons/1.md' },
            ],
          },
        ],
      }),
    );
    const lessons = await new FsLessonSource(root).lessons('b');
    expect(lessons).toEqual([
      { lessonId: 'b/one/one', title: 'One', body: 'First body.\n', chapter: 'One' },
      { lessonId: 'b/one/two', title: 'Two', body: 'Second body.\n', chapter: 'One' },
      { lessonId: 'b/two/three', title: 'Three', body: 'Third body.\n', chapter: 'Two' },
    ]);
  });

  it('refuses a lesson file outside the book', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    await writeFile(
      join(root, 'b/manifest.json'),
      JSON.stringify({
        bookSlug: 'b',
        chapters: [
          {
            id: 'b/one',
            index: 0,
            title: 'One',
            lessons: [{ id: 'b/one/x', index: 0, title: 'X', file: '../../etc/passwd' }],
          },
        ],
      }),
    );
    await expect(new FsLessonSource(root).lessons('b')).rejects.toThrow();
  });
});

// Folded by hand narrower than the writer's width: a whole-file rewrite would join the lines.
const START = `  b/one/start:
    reviewed: true # approved by the author
    summary: >-
      A summary folded by hand at a narrow width, so a
      whole-file rewrite would join these two lines.
    checks:
      - prompt: Which?
        choices: [A, B]
        answer: 1
        explain: Because B.
`;
const OLD = `  b/one/old:
    reviewed: false
    summary: Old.
    checks: []
`;
const WRAPPED = `# Hand-written practice; keep this note.\ncontract: arcadia.practice/v1\nlessons:\n${START}${OLD}`;

describe('YamlPracticeStore', () => {
  const setup = async (text?: string) => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    if (text !== undefined) await writeFile(join(root, 'b/practice.yaml'), text);
    return { root, store: new YamlPracticeStore(root), file: join(root, 'b/practice.yaml') };
  };

  it('keeps comments and upgrades v1', async () => {
    const { root, store, file } = await setup(V1);
    await store.addDrafts('b', [entry('b/one/next')]);
    const text = await readFile(file, 'utf8');
    expect(text).toContain('# Hand-written practice; keep this note.');
    expect(text).toContain('# approved by the author');
    expect(text).toContain('contract: arcadia.practice/v2');
    const loaded = await new PracticeLoader(root).load('b');
    expect(loaded.map((p) => p.lessonId)).toEqual(['b/one/start', 'b/one/next']);
    expect(loaded[0]).toMatchObject({ reviewed: true, summary: 'A short summary.', cards: [] });
    expect(loaded[1]).toEqual(entry('b/one/next'));
  });

  it('changes only the touched entry, byte for byte', async () => {
    const { store, file } = await setup(WRAPPED);
    await store.addDrafts('b', [entry('b/one/next')]);
    let text = await readFile(file, 'utf8');
    expect(text.startsWith(WRAPPED.replace('v1', 'v2'))).toBe(true);
    await store.replace('b', { ...entry('b/one/old', true), summary: 'Edited.' });
    text = await readFile(file, 'utf8');
    expect(
      text.startsWith(
        `# Hand-written practice; keep this note.\ncontract: arcadia.practice/v2\nlessons:\n${START}  b/one/old:\n    reviewed: true\n    summary: Edited.\n`,
      ),
    ).toBe(true);
    await store.drop('b', 'b/one/old');
    await store.drop('b', 'b/one/missing');
    text = await readFile(file, 'utf8');
    expect(
      text.startsWith(
        `# Hand-written practice; keep this note.\ncontract: arcadia.practice/v2\nlessons:\n${START}  b/one/next:\n`,
      ),
    ).toBe(true);
    expect((await store.load('b')).map((p) => p.lessonId)).toEqual(['b/one/start', 'b/one/next']);
  });

  it('adds a contract that is missing and empties the last entry cleanly', async () => {
    const { store, file } = await setup(`lessons:\n${OLD}`);
    await store.drop('b', 'b/one/old');
    expect(await readFile(file, 'utf8')).toBe('lessons: {}\ncontract: arcadia.practice/v2\n');
    await store.addDrafts('b', [entry('b/one/next')]);
    expect(await store.load('b')).toEqual([entry('b/one/next')]);
  });

  it('appends after a last line with no newline', async () => {
    const { store } = await setup(`contract: arcadia.practice/v2\nlessons:\n${OLD.trimEnd()}`);
    await store.addDrafts('b', [entry('b/one/next')]);
    expect((await store.load('b')).map((p) => p.lessonId)).toEqual(['b/one/old', 'b/one/next']);
  });

  it('passes each whole-entry write through the formatter, and validates what it returns', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const seen: string[] = [];
    const store = new YamlPracticeStore(root, {
      format: (text, path) => {
        seen.push(path);
        return Promise.resolve(`${text}# formatted\n`);
      },
    });
    await store.addDrafts('b', [entry('b/one/start')]);
    expect(await readFile(join(root, 'b/practice.yaml'), 'utf8')).toMatch(/# formatted\n$/);
    expect(seen).toEqual([join(root, 'b/practice.yaml')]);
    const broken = new YamlPracticeStore(root, { format: () => Promise.resolve('lessons: 3\n') });
    await expect(broken.drop('b', 'b/one/start')).rejects.toThrow();
    expect(await store.load('b')).toEqual([entry('b/one/start')]);
  });

  it('creates the file when missing', async () => {
    const { store, file } = await setup();
    expect(await store.load('b')).toEqual([]);
    await store.addDrafts('b', [entry('b/one/start')]);
    const text = await readFile(file, 'utf8');
    expect(text).toMatch(/^# .*arcadia -- enrich/m);
    expect(text).toContain('contract: arcadia.practice/v2');
    expect(await store.load('b')).toEqual([entry('b/one/start')]);
  });

  it('replaces one entry and drops one entry', async () => {
    const { store } = await setup();
    await store.addDrafts('b', [entry('b/a'), entry('b/b'), entry('b/c')]);
    await store.replace('b', { ...entry('b/b', true), summary: 'Edited.' });
    await store.drop('b', 'b/c');
    expect(await store.load('b')).toEqual([
      entry('b/a'),
      { ...entry('b/b', true), summary: 'Edited.' },
    ]);
  });

  it('refuses an entry that does not fit the schema, leaving the file alone', async () => {
    const { store, file } = await setup(V1);
    const bad = { ...entry('b/x'), checks: [{ prompt: 'Which?' }] } as unknown as LessonPractice;
    await expect(store.addDrafts('b', [bad])).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe(V1);
  });

  it('surfaces a read error other than a missing file', async () => {
    const { root, store } = await setup();
    await mkdir(join(root, 'b/practice.yaml'));
    await expect(store.drop('b', 'b/x')).rejects.toThrow(/EISDIR/);
  });

  it('serializes writes that arrive together', async () => {
    const { store } = await setup();
    await store.addDrafts('b', [entry('b/a'), entry('b/b')]);
    await Promise.all([store.setReviewed('b', 'b/a', true), store.setReviewed('b', 'b/b', true)]);
    expect((await store.load('b')).map((p) => p.reviewed)).toEqual([true, true]);
  });

  it('approves without touching the rest of the entry', async () => {
    const text = `contract: arcadia.practice/v2
lessons:
  b/a:
    reviewed: false
    # Author: tighten this summary later
    summary: >-
      A folded
      summary.
    checks:
      - prompt: Which?
        choices: [A, B]
        answer: 0
        explain: A.
`;
    const { store, file } = await setup(text);
    await store.setReviewed('b', 'b/a', true);
    expect(await readFile(file, 'utf8')).toBe(text.replace('reviewed: false', 'reviewed: true'));
    const failing = store.setReviewed('b', 'b/none', true);
    const after = store.setReviewed('b', 'b/a', false);
    await expect(failing).rejects.toThrow('no practice for b/none');
    await after;
    expect(await readFile(file, 'utf8')).toBe(text);
  });

  it('writes atomically', async () => {
    const { root, store } = await setup(V1);
    await store.drop('b', 'b/one/start');
    expect(await readdir(join(root, 'b'))).toEqual(['practice.yaml']);
  });
});

describe('FsEnrichCache', () => {
  it('caches by key', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const cache = new FsEnrichCache(root);
    const { summary, checks, cards, exam } = entry('b/z');
    const draft = { summary, checks, cards, exam };
    expect(await cache.get('b', 'b/z', 'k1')).toBeNull();
    await cache.put('b', 'b/z', 'k1', draft);
    await cache.put('b', 'b/a', 'k2', draft);
    expect(await cache.get('b', 'b/z', 'k1')).toEqual(draft);
    expect(await cache.get('b', 'b/z', 'other')).toBeNull();
    const file = JSON.parse(await readFile(join(root, 'b/enrich-cache.json'), 'utf8')) as {
      contract: string;
      entries: Record<string, unknown>;
    };
    expect(file.contract).toBe('arcadia.enrich-cache/v1');
    expect(Object.keys(file.entries)).toEqual(['b/a', 'b/z']);
    expect(await readdir(join(root, 'b'))).toEqual(['enrich-cache.json']);
  });

  it('forgets a lesson', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    const cache = new FsEnrichCache(root);
    await cache.forget('b', 'b/z');
    expect(await readdir(join(root, 'b'))).toEqual([]);
    const { summary, checks, cards, exam } = entry('b/z');
    await cache.put('b', 'b/z', 'k1', { summary, checks, cards, exam });
    await cache.forget('b', 'b/z');
    expect(await cache.get('b', 'b/z', 'k1')).toBeNull();
  });

  it('fails loudly on a corrupt cache', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'), { recursive: true });
    await writeFile(join(root, 'b/enrich-cache.json'), '{"contract":"nope"}');
    await expect(new FsEnrichCache(root).get('b', 'x', 'k')).rejects.toThrow();
  });
});

describe('practice entry YAML', () => {
  it('round-trips an entry without its ID or review flag', () => {
    const text = entryToYaml(entry('b/a', true));
    expect(text).not.toContain('b/a');
    expect(text).not.toContain('reviewed');
    const { summary, checks, cards, exam } = entry('b/a');
    expect(draftFromYaml(text)).toEqual({ summary, checks, cards, exam });
  });

  it('says what is wrong with a bad edit', () => {
    expect(() => draftFromYaml('summary: [unclosed')).toThrow(/^not valid YAML/);
    expect(() => draftFromYaml('summary: Hi\nchecks: nope')).toThrow(/checks:/);
    expect(() => draftFromYaml('- just a list')).toThrow(/^entry:/);
  });
});
