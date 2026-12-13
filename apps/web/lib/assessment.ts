// The weekly challenge, the final assessment, the course grade and certificates: composition for
// the Worker. Only their routes import it.
import { env } from 'cloudflare:workers';
import {
  DescribeCourseGrade,
  EarnXp,
  IssueCertificate,
  OpenChallenge,
  OpenFinal,
  OpenQuiz,
  SubmitChallenge,
  SubmitFinal,
  SubmitQuiz,
  MyCertificate,
  VerifyCertificate,
} from '@arcadia/application';
import {
  D1Activity,
  D1Assessments,
  D1Certificates,
  D1CourseRecord,
  D1Learners,
  D1ProgressStore,
  R2ChallengeBank,
  R2AssignmentKeys,
  R2ExamBank,
} from '@arcadia/infrastructure/edge';
import { AccessPolicy } from '@arcadia/domain';
import { ActionSignedSet, CatalogFacts, type ProRouteDeps } from './assessment-routes';
import { currentUser } from './auth';
import { accessStore, clock, sameOrigin } from './billing';
import { catalog } from './catalog';
import { privateFiles } from './private-files';

const nowSeconds = () => Math.floor(Date.now() / 1000);
export const actionSecret = () => env.ACTION_TOKEN_SECRET as string | undefined;
const signed = () => new ActionSignedSet(actionSecret() ?? '', nowSeconds);
const earnXp = () => new EarnXp(new D1Activity(env.DB), new D1Learners(env.DB), clock);
const report = (what: string) => (error: unknown) => {
  console.error(`${what}: XP could not be written`, error);
};
export const courseFacts = new CatalogFacts(catalog.books);

export const openChallenge = () =>
  new OpenChallenge(
    new D1ProgressStore(env.DB),
    new R2ChallengeBank(privateFiles()),
    new D1Assessments(env.DB),
    signed(),
    new D1Learners(env.DB),
    clock,
    courseFacts,
  );

export const submitChallenge = () =>
  new SubmitChallenge(
    new R2ChallengeBank(privateFiles()),
    new D1Assessments(env.DB),
    signed(),
    new D1Learners(env.DB),
    clock,
    earnXp(),
    report('challenge'),
  );

export const openFinal = () =>
  new OpenFinal(
    courseFacts,
    new D1ProgressStore(env.DB),
    new D1Assessments(env.DB),
    new R2ExamBank(privateFiles()),
    signed(),
    clock,
  );

export const submitFinal = () =>
  new SubmitFinal(
    new R2ExamBank(privateFiles()),
    new D1Assessments(env.DB),
    signed(),
    clock,
    earnXp(),
    report('final assessment'),
  );

export const openQuiz = () =>
  new OpenQuiz(new R2AssignmentKeys(privateFiles()), new D1Assessments(env.DB), signed(), clock);

export const submitQuiz = () =>
  new SubmitQuiz(
    new R2AssignmentKeys(privateFiles()),
    new D1Assessments(env.DB),
    signed(),
    clock,
    earnXp(),
    report('quiz'),
  );

export const describeCourseGrade = () =>
  new DescribeCourseGrade(
    courseFacts,
    new D1CourseRecord(env.DB),
    new D1Assessments(env.DB),
    new D1ProgressStore(env.DB),
    new D1Certificates(env.DB),
  );

export const issueCertificate = () =>
  new IssueCertificate(describeCourseGrade(), courseFacts, new D1Certificates(env.DB), clock, () =>
    crypto.randomUUID().replaceAll('-', ''),
  );

export const verifyCertificate = () => new VerifyCertificate(new D1Certificates(env.DB));

export const myCertificate = () => new MyCertificate(new D1Certificates(env.DB));

/** The session, origin, plan and course checks every Pro route shares. */
export const proDeps = (): ProRouteDeps => ({
  userId: async (request) => (await currentUser(request))?.id ?? null,
  sameOrigin,
  hasPro: async (userId) =>
    new AccessPolicy().hasPro(await accessStore().entitlement(userId), clock.today()),
  known: (book) => courseFacts.of(book) !== null,
});
