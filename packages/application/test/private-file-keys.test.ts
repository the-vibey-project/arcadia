// Where each private file lives, in the bucket or the Worker's bundle. The same keys are used by
// the build (what it writes), the deploy (what it uploads) and the routes (what they read), so a
// change here must be deliberate.
import { describe, expect, it } from 'vitest';
import { assignmentKeyPath, challengeBankKey, examBankKey, premiumLessonKey } from '../src/index';

describe('private file keys', () => {
  it('place each kind of file under its own folder', () => {
    expect(premiumLessonKey('b/c/l')).toBe('lessons/b/c/l.json');
    expect(challengeBankKey('book')).toBe('challenge/book.json');
    expect(examBankKey('book')).toBe('exam/book.json');
    expect(assignmentKeyPath('book/quiz')).toBe('assignments/book/quiz.json');
  });
});
