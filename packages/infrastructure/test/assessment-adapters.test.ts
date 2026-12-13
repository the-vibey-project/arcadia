import { describe, expect, it } from 'vitest';
import { instant } from '@arcadia/domain';
import {
  D1Assessments,
  D1Certificates,
  D1CourseRecord,
  R2ChallengeBank,
  R2ExamBank,
} from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const T = '2026-12-12T12:00:00.000Z';
const at = (hours: number) => instant(new Date(Date.parse(T) + hours * 3_600_000).toISOString());

const setup = () => {
  const d1 = new SqliteD1();
  d1.db.exec(
    `insert into "user" values ('u2', 'B', 'b@example.com', 1, null, '2026-12-01', '2026-12-01')`,
  );
  return {
    d1,
    attempts: new D1Assessments(d1),
    record: new D1CourseRecord(d1),
    certs: new D1Certificates(d1),
  };
};

describe('D1Assessments', () => {
  it('stores one challenge a week and counts it toward each of its books, exactly', async () => {
    const { attempts } = setup();
    expect(await attempts.recordChallenge('u1', '2026-W50', 80, ['b', 'c'], at(0))).toBe(true);
    expect(await attempts.recordChallenge('u1', '2026-W50', 10, ['b'], at(1))).toBe(false);
    await attempts.recordChallenge('u1', '2026-W51', 60, ['b2'], at(168));
    await attempts.recordChallenge('u1', '2026-W52', 70, ['b'], at(336));
    expect(await attempts.challenge('u1', '2026-W50')).toEqual({ score: 80 });
    expect(await attempts.challenge('u1', '2026-W49')).toBeNull();
    expect(await attempts.challengeScores('u1', 'b')).toEqual([
      { score: 80, at: at(0) },
      { score: 70, at: at(336) },
    ]);
    expect(await attempts.challengeScores('u1', 'b2')).toEqual([{ score: 60, at: at(168) }]);
    expect(await attempts.challengeScores('u2', 'b')).toEqual([]);
  });

  it('recordFinal refuses a second attempt inside 24 hours, in one statement', async () => {
    const { attempts } = setup();
    expect(await attempts.final('u1', 'b')).toBeNull();
    expect(await attempts.recordFinal('u1', 'b', 60, at(0), at(-24))).toBe(true);
    expect(await attempts.recordFinal('u1', 'b', 90, at(1), at(-23))).toBe(false);
    expect(await attempts.final('u1', 'b')).toEqual({
      best: 60,
      attempts: 1,
      lastAttemptAt: at(0),
    });
    expect(await attempts.recordFinal('u1', 'b', 50, at(25), at(1))).toBe(true);
    expect(await attempts.final('u1', 'b')).toEqual({
      best: 60,
      attempts: 2,
      lastAttemptAt: at(25),
    });
  });
});

describe('D1Assessments quizzes', () => {
  it('records under quiz:<id> with the final’s rule, apart from the final of the same name', async () => {
    const { d1, attempts } = setup();
    expect(await attempts.quiz('u1', 'b/q1')).toBeNull();
    expect(await attempts.recordQuiz('u1', 'b/q1', 50, at(0), at(-24))).toBe(true);
    // Seconds later: refused, best and count unchanged.
    expect(await attempts.recordQuiz('u1', 'b/q1', 100, at(0.01), at(-23.99))).toBe(false);
    expect(await attempts.quiz('u1', 'b/q1')).toEqual({
      best: 50,
      attempts: 1,
      lastAttemptAt: at(0),
    });
    expect(await attempts.recordQuiz('u1', 'b/q1', 30, at(25), at(1))).toBe(true);
    expect(await attempts.quiz('u1', 'b/q1')).toEqual({
      best: 50,
      attempts: 2,
      lastAttemptAt: at(25),
    });
    expect(await attempts.quiz('u2', 'b/q1')).toBeNull();
    expect(await attempts.final('u1', 'b/q1')).toBeNull();
    const rows = d1.db.prepare(`select assessmentId from assessment_attempt`).all();
    expect(rows).toEqual([{ assessmentId: 'quiz:b/q1' }]);
  });
});

describe('D1CourseRecord', () => {
  it('counts first attempts at the book’s checks only', async () => {
    const { d1, record } = setup();
    d1.db.exec(`insert into check_attempt values
      ('u1', 'b/c/l#0', 1, '${T}'), ('u1', 'b/c/l#1', 0, '${T}'), ('u1', 'b2/c/l#0', 1, '${T}')`);
    expect(await record.checks('u1', 'b')).toEqual({ correct: 1, answered: 2 });
    expect(await record.checks('u2', 'b')).toEqual({ correct: 0, answered: 0 });
  });
});

describe('D1CourseRecord quizzes', () => {
  it('gives each of the book’s quizzes its best percentage, and nothing else', async () => {
    const { d1, attempts, record } = setup();
    // Old written work never counts: only quizzes are graded.
    d1.db.exec(`insert into submission values
      ('s1', 'u1', 'b/essay', 'written', null, 'w', 'queued', '${T}')`);
    await attempts.recordQuiz('u1', 'b/q2', 80, at(0), at(-24));
    await attempts.recordQuiz('u1', 'b/q1', 40, at(0), at(-24));
    await attempts.recordQuiz('u1', 'b/q1', 70, at(30), at(6));
    await attempts.recordQuiz('u1', 'b2/q1', 100, at(0), at(-24));
    await attempts.recordQuiz('u2', 'b/q3', 100, at(0), at(-24));
    await attempts.recordFinal('u1', 'b', 100, at(0), at(-24));
    expect(await record.assignments('u1', 'b')).toEqual([
      { assignmentId: 'b/q1', best: 70 },
      { assignmentId: 'b/q2', best: 80 },
    ]);
    expect(await record.assignments('u2', 'b')).toEqual([{ assignmentId: 'b/q3', best: 100 }]);
  });
});

describe('D1Certificates', () => {
  const cert = {
    id: 'a'.repeat(32),
    userId: 'u1',
    book: 'b',
    title: 'Book',
    percent: 88.5,
    letter: 'B' as const,
    hours: 135.2,
    credits: 3,
    name: 'Ada Lovelace',
    issuedAt: at(0),
  };

  it('issues one certificate per learner and book', async () => {
    const { certs } = setup();
    expect(await certs.issue(cert)).toEqual(cert);
    expect(await certs.issue({ ...cert, id: 'b'.repeat(32), name: 'Other' })).toEqual(cert);
    expect(await certs.byId(cert.id)).toEqual(cert);
    expect(await certs.byId('b'.repeat(32))).toBeNull();
    expect(await certs.mine('u1', 'b')).toEqual(cert);
    expect(await certs.mine('u1', 'c')).toBeNull();
    expect(await certs.issue({ ...cert, id: 'c'.repeat(32), book: 'c', credits: null })).toEqual({
      ...cert,
      id: 'c'.repeat(32),
      book: 'c',
      credits: null,
    });
  });

  it('goes when the account goes', async () => {
    const { d1, certs } = setup();
    await certs.issue({ ...cert, userId: 'u2' });
    d1.db.exec(`delete from "user" where id = 'u2'`);
    expect(await certs.byId(cert.id)).toBeNull();
  });
});

describe('R2 banks', () => {
  const bucket = (files: Record<string, unknown>) => ({
    get: (key: string) =>
      Promise.resolve(
        key in files ? { text: () => Promise.resolve(JSON.stringify(files[key])) } : null,
      ),
  });
  it('read a book’s banks, and nothing for a missing one', async () => {
    const item = {
      id: 'b/l#0',
      lessonId: 'b/l',
      prompt: 'p',
      choices: ['a'],
      answer: 0,
      explain: 'e',
    };
    const r2 = bucket({ 'challenge/b.json': { 'b/l': [item] }, 'exam/b.json': [item] });
    expect(await new R2ChallengeBank(r2).book('b')).toEqual({ 'b/l': [item] });
    expect(await new R2ExamBank(r2).book('b')).toEqual([item]);
    expect(await new R2ChallengeBank(r2).book('x')).toEqual({});
    expect(await new R2ExamBank(r2).book('x')).toEqual([]);
  });
});
