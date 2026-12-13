import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { instant } from '@arcadia/domain';
import { PracticeLoader } from '../src/catalog/practice-loader';
import { D1CheckAttempts, R2PracticeKeys } from '../src/edge';
import { tempDir } from './helpers';
import { SqliteD1 } from './sqlite-d1';

const YAML = `contract: arcadia.practice/v1
lessons:
  b/intro/start:
    reviewed: false
    summary: A short summary.
    checks:
      - prompt: Which?
        choices: [A, B]
        answer: 1
        explain: Because B.
`;

const V2 = `contract: arcadia.practice/v2
lessons:
  b/intro/start:
    reviewed: true
    summary: A short summary.
    checks:
      - prompt: Which?
        choices: [A, B]
        answer: 1
        explain: Because B.
    cards:
      - front: Grace is…
        back: a gift
        quote: Grace is a gift.
    exam:
      - prompt: Earned?
        choices: [Yes, No]
        answer: 1
        explain: Never.
        quote: not earned
`;

describe('PracticeLoader', () => {
  it('loads practice keyed by lesson, and nothing when the file is absent', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'));
    await writeFile(join(root, 'b/practice.yaml'), YAML);
    const loader = new PracticeLoader(root);
    expect(await loader.load('b')).toEqual([
      {
        lessonId: 'b/intro/start',
        reviewed: false,
        summary: 'A short summary.',
        checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 1, explain: 'Because B.' }],
        cards: [],
        exam: [],
      },
    ]);
    expect(await loader.load('none')).toEqual([]);
  });

  it('rejects unknown keys and rethrows other read errors', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'));
    await writeFile(join(root, 'b/practice.yaml'), YAML.replace('explain:', 'explian:'));
    await expect(new PracticeLoader(root).load('b')).rejects.toThrow();
    await mkdir(join(root, 'd/practice.yaml'), { recursive: true });
    await expect(new PracticeLoader(root).load('d')).rejects.toThrow(/EISDIR/);
  });

  it('loads v2 cards and exam items', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'));
    await writeFile(join(root, 'b/practice.yaml'), V2);
    const [lesson] = await new PracticeLoader(root).load('b');
    expect(lesson?.cards).toEqual([
      { front: 'Grace is…', back: 'a gift', quote: 'Grace is a gift.' },
    ]);
    expect(lesson?.exam).toEqual([
      {
        prompt: 'Earned?',
        choices: ['Yes', 'No'],
        answer: 1,
        explain: 'Never.',
        quote: 'not earned',
      },
    ]);
  });

  it('fails on a v2 key typo and on an unknown contract', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'));
    await writeFile(join(root, 'b/practice.yaml'), V2.replace('cards:', 'card:'));
    await expect(new PracticeLoader(root).load('b')).rejects.toThrow();
    await writeFile(join(root, 'b/practice.yaml'), YAML.replace('/v1', '/v3'));
    await expect(new PracticeLoader(root).load('b')).rejects.toThrow();
  });

  it('keeps v1 files free of v2 keys', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'b'));
    await writeFile(join(root, 'b/practice.yaml'), V2.replace('/v2', '/v1'));
    await expect(new PracticeLoader(root).load('b')).rejects.toThrow();
  });
});

describe('R2PracticeKeys', () => {
  const stored = { lessonId: 'b/c/l', checks: [{ answer: 1, explain: 'B.' }], cards: [], exam: [] };
  const asked: string[] = [];
  const bucket = {
    get: async (key: string) => {
      asked.push(key);
      return Promise.resolve(
        key === 'keys/b/c/l.json'
          ? { text: async () => Promise.resolve(JSON.stringify(stored)) }
          : null,
      );
    },
  };

  it('reads a lesson key from the keys folder, and nothing when there is none', async () => {
    const keys = new R2PracticeKeys(bucket);
    expect(await keys.open('b/c/l')).toEqual(stored);
    expect(await keys.open('b/c/none')).toBeNull();
    expect(asked).toEqual(['keys/b/c/l.json', 'keys/b/c/none.json']);
  });
});

describe('D1CheckAttempts', () => {
  const first = instant('2026-12-11T12:00:00.000Z');
  const later = instant('2026-12-11T12:05:00.000Z');

  it('stores the first attempt at a check and keeps it', async () => {
    const d1 = new SqliteD1();
    const attempts = new D1CheckAttempts(d1);
    expect(await attempts.recordFirst('u1', 'b/c/l#0', false, first)).toBe(true);
    expect(await attempts.recordFirst('u1', 'b/c/l#0', true, later)).toBe(false);
    expect(await attempts.recordFirst('u1', 'b/c/l#1', true, later)).toBe(true);
    expect(d1.db.prepare('select * from check_attempt order by checkId').all()).toEqual([
      { userId: 'u1', checkId: 'b/c/l#0', correct: 0, attemptedAt: first },
      { userId: 'u1', checkId: 'b/c/l#1', correct: 1, attemptedAt: later },
    ]);
  });

  it("goes with the learner's account", async () => {
    const d1 = new SqliteD1();
    await new D1CheckAttempts(d1).recordFirst('u1', 'b/c/l#0', true, first);
    d1.db.exec(`delete from "user" where id = 'u1'`);
    expect(d1.db.prepare('select count(*) as n from check_attempt').get()).toEqual({ n: 0 });
  });
});
