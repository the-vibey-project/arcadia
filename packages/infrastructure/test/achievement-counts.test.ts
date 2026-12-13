import { describe, expect, it } from 'vitest';
import { D1AchievementCounts } from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const run = (d1: SqliteD1, sql: string, ...values: unknown[]) =>
  d1
    .prepare(sql)
    .bind(...values)
    .all();

const submit = (d1: SqliteD1, id: string, userId: string, assignmentId: string) =>
  run(
    d1,
    `INSERT INTO submission (id, userId, assignmentId, kind, rubricId, body, status, submittedAt)
     VALUES (?, ?, ?, 'written', null, 'text', 'queued', '2026-12-12T00:00:00.000Z')`,
    id,
    userId,
    assignmentId,
  );

const attempt = (d1: SqliteD1, userId: string, assessmentId: string) =>
  run(
    d1,
    `INSERT INTO assessment_attempt (userId, assessmentId, best, attempts, lastAttemptAt, books)
     VALUES (?, ?, 80, 1, '2026-12-12T00:00:00.000Z', ',b,')`,
    userId,
    assessmentId,
  );

describe('D1AchievementCounts', () => {
  it('counts one learner’s assignments, weekly challenges and certificates in one statement', async () => {
    const d1 = new SqliteD1();
    await run(
      d1,
      `insert into "user" values ('u2', 'B', 'b@example.com', 1, null, '2026-12-01', '2026-12-01')`,
    );
    const counts = new D1AchievementCounts(d1);
    expect(await counts.counts('u1')).toEqual({ assignments: 0, challenges: 0, certificates: 0 });
    await attempt(d1, 'u1', 'quiz:b/q1');
    await attempt(d1, 'u1', 'quiz:b/q2');
    await attempt(d1, 'u2', 'quiz:b/q1');
    await attempt(d1, 'u1', 'boss:2026-W49');
    await attempt(d1, 'u1', 'boss:2026-W50');
    await attempt(d1, 'u1', 'final:b');
    await attempt(d1, 'u2', 'boss:2026-W50');
    await run(
      d1,
      `INSERT INTO certificate (id, userId, book, title, percent, letter, hours, credits, name, issuedAt)
       VALUES (?, 'u1', 'b', 'The Book', 90, 'A', 10, null, 'Ada', '2026-12-12T00:00:00.000Z')`,
      'a'.repeat(32),
    );
    expect(await counts.counts('u1')).toEqual({ assignments: 2, challenges: 2, certificates: 1 });
    expect(await counts.counts('u2')).toEqual({ assignments: 1, challenges: 1, certificates: 0 });
  });

  it('counts each quiz taken as an assignment, and old written work not at all', async () => {
    const d1 = new SqliteD1();
    const counts = new D1AchievementCounts(d1);
    await submit(d1, 's1', 'u1', 'b/essay');
    await attempt(d1, 'u1', 'quiz:b/q1');
    await attempt(d1, 'u1', 'quiz:c/q1');
    await attempt(d1, 'u1', 'final:b');
    expect(await counts.counts('u1')).toEqual({ assignments: 2, challenges: 0, certificates: 0 });
  });
});
