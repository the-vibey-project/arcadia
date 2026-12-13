// The course grade and certificates (spec §2 and §5, Plan 6 rulings 5–7). The grade is computed
// on every read from the learner's record (domain GradePolicy); a certificate is claimed with
// the name to print once the grade passes, frozen at issue, one per learner and book, and public
// by its unguessable id on /verify. Pro only, except /verify: the routes check the plan.
import {
  CertificateName,
  GradePolicy,
  type CertificateNameInterface,
  type GradePolicyInterface,
} from '@arcadia/domain';
import type {
  InstantClockInterface,
  ProgressStoreInterface,
} from './interfaces/account-ports.interface';
import type {
  AssessmentStoreInterface,
  Certificate,
  CertificateStoreInterface,
  CourseFactsInterface,
  CourseGradeView,
  CourseRecordInterface,
  IssueResult,
  PublicCertificate,
} from './interfaces/assessment-ports.interface';

const CERTIFICATE_ID = /^[0-9a-f]{32}$/;

export class DescribeCourseGrade {
  constructor(
    private readonly facts: CourseFactsInterface,
    private readonly record: CourseRecordInterface,
    private readonly attempts: AssessmentStoreInterface,
    private readonly progress: ProgressStoreInterface,
    private readonly certificates: CertificateStoreInterface,
    private readonly policy: GradePolicyInterface = new GradePolicy(),
  ) {}

  async run(userId: string, book: string): Promise<CourseGradeView | null> {
    const course = this.facts.of(book);
    if (!course) return null;
    const [submitted, checks, challenges, final, done, certificate] = await Promise.all([
      this.record.assignments(userId, book),
      this.record.checks(userId, book),
      this.attempts.challengeScores(userId, book),
      this.attempts.final(userId, book),
      this.progress.list(userId),
      this.certificates.mine(userId, book),
    ]);
    const best = new Map(submitted.map((s) => [s.assignmentId, s.best]));
    const finished = new Set(done.map((c) => c.lessonId));
    const input = {
      assignments: course.assignments.map((a) => ({
        id: a.id,
        hours: a.hours,
        best: best.get(a.id) ?? null,
        submitted: best.has(a.id),
      })),
      final: final?.best ?? null,
      challenges: challenges.map((c) => c.score),
      checks: { correct: checks.correct, total: course.checks },
      lessonsDone: course.lessonIds.filter((id) => finished.has(id)).length,
      lessonsTotal: course.lessonIds.length,
    };
    return { grade: this.policy.of(input), parts: this.policy.parts(input), certificate };
  }
}

export class IssueCertificate {
  constructor(
    private readonly grades: DescribeCourseGrade,
    private readonly facts: CourseFactsInterface,
    private readonly certificates: CertificateStoreInterface,
    private readonly clock: InstantClockInterface,
    /** 32 lowercase hex characters, unguessable. */
    private readonly newId: () => string,
    private readonly names: CertificateNameInterface = new CertificateName(),
  ) {}

  async run(userId: string, book: string, rawName: unknown): Promise<IssueResult> {
    const course = this.facts.of(book);
    if (!course) return { status: 'not_found' };
    const existing = await this.certificates.mine(userId, book);
    if (existing) return { status: 'issued', certificate: existing };
    const name = this.names.clean(rawName);
    if (name === null) return { status: 'bad_name' };
    const { grade } = (await this.grades.run(userId, book)) as { grade: CourseGradeView['grade'] };
    if (!grade.passed) return { status: 'not_passed', grade };
    const certificate = await this.certificates.issue({
      id: this.newId(),
      userId,
      book,
      title: course.title,
      percent: grade.percent,
      letter: grade.letter,
      hours: course.hours,
      credits: course.credits ?? null,
      name,
      issuedAt: this.clock.now(),
    });
    return { status: 'issued', certificate };
  }
}

/** Everything on a certificate but the account it belongs to. */
const publicOf = (found: Certificate): PublicCertificate => ({
  id: found.id,
  book: found.book,
  title: found.title,
  percent: found.percent,
  letter: found.letter,
  hours: found.hours,
  credits: found.credits,
  name: found.name,
  issuedAt: found.issuedAt,
});

export class VerifyCertificate {
  constructor(private readonly certificates: CertificateStoreInterface) {}

  /** A certificate as anyone may see it; null for an unknown or malformed id (no read then). */
  async run(id: unknown): Promise<PublicCertificate | null> {
    if (typeof id !== 'string' || !CERTIFICATE_ID.test(id)) return null;
    const found = await this.certificates.byId(id);
    return found ? publicOf(found) : null;
  }
}

/**
 * A learner's own certificate for a book, for one who no longer has Pro: the grade is hidden
 * from them, but the certificate they earned stays theirs to find (M5 Plan 6 review, I7).
 */
export class MyCertificate {
  constructor(private readonly certificates: CertificateStoreInterface) {}

  async run(userId: string, book: string): Promise<PublicCertificate | null> {
    const found = await this.certificates.mine(userId, book);
    return found ? publicOf(found) : null;
  }
}
