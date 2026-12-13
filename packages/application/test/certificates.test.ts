import { describe, expect, it } from 'vitest';
import { instant, type Completion } from '@arcadia/domain';
import {
  DescribeCourseGrade,
  IssueCertificate,
  MyCertificate,
  VerifyCertificate,
  type Certificate,
  type CertificateStoreInterface,
  type CourseFacts,
  type CourseRecordInterface,
  type ProgressStoreInterface,
} from '../src';
import { MemoryAttempts, MemoryFacts, facts } from './assessment-doubles';

const T = instant('2026-12-12T12:00:00.000Z');

class Progress implements ProgressStoreInterface {
  constructor(public done: Completion[]) {}
  list() {
    return Promise.resolve(this.done);
  }
  add() {
    return Promise.resolve([]);
  }
}

class Record implements CourseRecordInterface {
  assignmentRows: { assignmentId: string; best: number }[] = [
    { assignmentId: 'b/essay', best: 80 },
    { assignmentId: 'b/code', best: 100 },
  ];
  checks() {
    return Promise.resolve({ correct: 8, answered: 9 });
  }
  assignments() {
    return Promise.resolve(this.assignmentRows);
  }
}

class Certificates implements CertificateStoreInterface {
  rows: Certificate[] = [];
  reads = 0;
  issue(c: Certificate) {
    const found = this.rows.find((r) => r.userId === c.userId && r.book === c.book);
    if (!found) this.rows.push(c);
    return Promise.resolve(found ?? c);
  }
  byId(id: string) {
    this.reads += 1;
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }
  mine(userId: string, book: string) {
    return Promise.resolve(this.rows.find((r) => r.userId === userId && r.book === book) ?? null);
  }
}

const setup = (course: CourseFacts = facts()) => {
  const known = new MemoryFacts({ b: course });
  const record = new Record();
  const attempts = new MemoryAttempts();
  for (const week of ['2026-W48', '2026-W49', '2026-W50']) {
    void attempts.recordChallenge('u1', week, 90, ['b'], T);
  }
  void attempts.recordFinal('u1', 'b', 85, T, T);
  const progress = new Progress([
    { lessonId: 'b/c/l1', completedAt: T },
    { lessonId: 'b/c/l2', completedAt: T },
  ]);
  const certificates = new Certificates();
  const describeGrade = new DescribeCourseGrade(known, record, attempts, progress, certificates);
  let n = 0;
  const issue = new IssueCertificate(describeGrade, known, certificates, { now: () => T }, () => {
    n += 1;
    return String(n).repeat(32);
  });
  return { record, attempts, certificates, describeGrade, issue };
};

describe('DescribeCourseGrade', () => {
  it('computes the grade and its parts from the record', async () => {
    const { describeGrade } = setup();
    const view = await describeGrade.run('u1', 'b');
    // assignments (3 h × 80 + 1 h × 100) / 4 = 85; final 85; challenges 90; checks 8/10 = 80
    expect(view?.parts).toEqual({ assignments: 85, final: 85, challenges: 90, checks: 80 });
    expect(view?.grade).toEqual({ percent: 85.3, letter: 'B', passed: true, gaps: [] });
    expect(view?.certificate).toBeNull();
    expect(await describeGrade.run('u1', 'nope')).toBeNull();
  });

  it('counts an assignment never submitted as a gap', async () => {
    const { describeGrade, record } = setup();
    record.assignmentRows = [{ assignmentId: 'b/essay', best: 80 }];
    expect((await describeGrade.run('u1', 'b'))?.grade.gaps).toEqual(['assignments_unsubmitted']);
  });

  it('shows the final as missing before the first attempt', async () => {
    const { describeGrade, attempts } = setup();
    attempts.finals.clear();
    const view = await describeGrade.run('u1', 'b');
    expect(view?.parts.final).toBeNull();
    expect(view?.grade.gaps).toEqual(['final']);
  });
});

describe('IssueCertificate', () => {
  it('an assignment quiz not yet taken holds the certificate', async () => {
    const { issue, record } = setup();
    record.assignmentRows = [{ assignmentId: 'b/code', best: 100 }];
    const held = await issue.run('u1', 'b', 'Ada Lovelace');
    expect(held).toMatchObject({
      status: 'not_passed',
      grade: { gaps: ['assignments_unsubmitted'] },
    });
    record.assignmentRows = [
      { assignmentId: 'b/essay', best: 90 },
      { assignmentId: 'b/code', best: 100 },
    ];
    expect((await issue.run('u1', 'b', 'Ada Lovelace')).status).toBe('issued');
  });

  it('a certificate outlives Pro and is never issued twice', async () => {
    const { issue, record, describeGrade } = setup();
    const first = await issue.run('u1', 'b', '  Ada   Lovelace ');
    expect(first).toEqual({
      status: 'issued',
      certificate: {
        id: '1'.repeat(32),
        userId: 'u1',
        book: 'b',
        title: 'The Book',
        percent: 85.3,
        letter: 'B',
        hours: 135.4,
        credits: 3,
        name: 'Ada Lovelace',
        issuedAt: T,
      },
    });
    // Later the grade drops below a pass (Pro lapsed, nothing new graded): the claim still stands.
    record.assignmentRows = [];
    const again = await issue.run('u1', 'b', 'Someone Else');
    expect(again).toEqual(first);
    expect((await describeGrade.run('u1', 'b'))?.certificate).toEqual(
      (first as { certificate: Certificate }).certificate,
    );
  });

  it('records no credits for a course without them', async () => {
    const { book, title, lessonIds, checks, assignments, hours } = facts();
    const { issue } = setup({ book, title, lessonIds, checks, assignments, hours });
    const result = await issue.run('u1', 'b', 'Ada');
    expect((result as { certificate: Certificate }).certificate.credits).toBeNull();
  });

  it('refuses a bad name and an unknown book', async () => {
    const { issue } = setup();
    expect(await issue.run('u1', 'b', '<x>')).toEqual({ status: 'bad_name' });
    expect(await issue.run('u1', 'b', 42)).toEqual({ status: 'bad_name' });
    expect(await issue.run('u1', 'nope', 'Ada')).toEqual({ status: 'not_found' });
  });
});

describe('MyCertificate', () => {
  it("gives a learner their own certificate for a book, without the account's id", async () => {
    const { issue, certificates } = setup();
    const mine = new MyCertificate(certificates);
    expect(await mine.run('u1', 'b')).toBeNull();
    await issue.run('u1', 'b', 'Ada');
    const shown = await mine.run('u1', 'b');
    expect(shown).toMatchObject({ id: '1'.repeat(32), name: 'Ada', letter: 'B' });
    expect(shown).not.toHaveProperty('userId');
    expect(await mine.run('u2', 'b')).toBeNull();
  });
});

describe('VerifyCertificate', () => {
  it('shows a certificate without its account, and ignores malformed ids', async () => {
    const { issue, certificates } = setup();
    await issue.run('u1', 'b', 'Ada');
    const verify = new VerifyCertificate(certificates);
    const shown = await verify.run('1'.repeat(32));
    expect(shown).toMatchObject({ name: 'Ada', title: 'The Book', letter: 'B' });
    expect(shown).not.toHaveProperty('userId');
    expect(await verify.run('2'.repeat(32))).toBeNull();
    const reads = certificates.reads;
    expect(await verify.run('../etc')).toBeNull();
    expect(await verify.run('A'.repeat(32))).toBeNull();
    expect(await verify.run(42)).toBeNull();
    expect(certificates.reads).toBe(reads);
  });
});
