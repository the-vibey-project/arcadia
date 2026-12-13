// The private quiz files: each is checked against course.yaml's quiz schema, so a file that does
// not fit reads as "not open", never as a crash.
import { describe, expect, it } from 'vitest';
import { R2AssignmentKeys } from '../src/edge';

const question = (answer: number) => ({ prompt: 'p', choices: ['a', 'b'], answer, quote: 'q' });

describe('R2AssignmentKeys', () => {
  const quiz = {
    id: 'demo/quiz',
    book: 'demo',
    kind: 'quiz',
    reviewed: true,
    title: 'Quiz',
    hours: 0.5,
    scenario: 'A scenario.',
    questions: [0, 1, 0, 1, 0, 1].map(question),
  };
  const keysOf = (text: string | null, reads: string[] = []) =>
    new R2AssignmentKeys({
      get: (key: string) => {
        reads.push(key);
        return Promise.resolve(text === null ? null : { text: () => Promise.resolve(text) });
      },
    });
  const bad = (over: object) => JSON.stringify({ ...quiz, ...over });

  it('reads a quiz from its key, with or without a scenario', async () => {
    const reads: string[] = [];
    expect(await keysOf(JSON.stringify(quiz), reads).open('demo/quiz')).toEqual(quiz);
    expect(reads).toEqual(['assignments/demo/quiz.json']);
    const bare: Record<string, unknown> = { ...quiz };
    delete bare.scenario;
    expect(await keysOf(JSON.stringify(bare)).open('demo/quiz')).toEqual(bare);
  });

  it('reads a missing file, broken JSON and a file that does not fit as not open', async () => {
    expect(await keysOf(null).open('demo/quiz')).toBeNull();
    expect(await keysOf('{not json').open('demo/quiz')).toBeNull();
    expect(await keysOf('{"id":"demo/essay","kind":"written"}').open('demo/essay')).toBeNull();
    expect(await keysOf(bad({ questions: [] })).open('demo/quiz')).toBeNull();
    expect(await keysOf(bad({ title: undefined })).open('demo/quiz')).toBeNull();
    expect(await keysOf(bad({ reviewed: 'yes' })).open('demo/quiz')).toBeNull();
    expect(await keysOf(bad({ book: undefined })).open('demo/quiz')).toBeNull();
    const pointsNowhere = [...quiz.questions.slice(1), question(2)];
    expect(await keysOf(bad({ questions: pointsNowhere })).open('demo/quiz')).toBeNull();
  });
});
