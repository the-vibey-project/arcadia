// The habit loop's composition root for the Worker: XP, the streak, the daily review. Only the
// review, habit and learner routes and the two that award XP import it, so ts-fsrs stays out of
// every other route.
import { env } from 'cloudflare:workers';
import {
  BuildReviewSession,
  DescribeHabit,
  EarnXp,
  RateCards,
  SetTimeZone,
  type ReviewAccess,
} from '@arcadia/application';
import { AccessPolicy, type XpEvent } from '@arcadia/domain';
import {
  D1Activity,
  D1CardStates,
  D1Learners,
  D1ProgressStore,
  R2CardBank,
  TsFsrsScheduler,
} from '@arcadia/infrastructure/edge';
import { accessStore, clock } from './billing';
import { findLesson } from './catalog';
import { privateFiles } from './private-files';

/** Built once per isolate: ts-fsrs prepares its scheduler asynchronously. */
const scheduler = new TsFsrsScheduler();

const earnXp = () => new EarnXp(new D1Activity(env.DB), new D1Learners(env.DB), clock);

export const describeHabit = () =>
  new DescribeHabit(new D1Activity(env.DB), new D1Learners(env.DB), clock);

export const setTimeZone = () => new SetTimeZone(new D1Learners(env.DB), clock);

export const buildReviewSession = () =>
  new BuildReviewSession(
    new R2CardBank(privateFiles()),
    new D1CardStates(env.DB),
    new D1ProgressStore(env.DB),
    clock,
  );

export const rateCards = () =>
  new RateCards(
    new R2CardBank(privateFiles()),
    new D1CardStates(env.DB),
    scheduler,
    earnXp(),
    clock,
    new D1ProgressStore(env.DB),
    (error) => {
      console.error('review: a rating could not be fully recorded', error);
    },
  );

/** The catalog's lesson for an id, or undefined for anything it does not publish. */
export const lessonOf = (lessonId: string) => {
  const [book = '', chapter = '', lesson = ''] = lessonId.split('/');
  const found = findLesson(book, chapter, lesson);
  return found?.lesson.id === lessonId ? found.lesson : undefined;
};

/**
 * Whose cards a learner may review: free lessons' for everyone signed in, every lesson's with
 * Pro (on preview, only for the allow-listed accounts). Losing Pro hides premium cards and
 * keeps their schedule, so they come back where they were.
 */
export async function reviewAccess(userId: string): Promise<ReviewAccess> {
  const pro = new AccessPolicy().hasPro(await accessStore().entitlement(userId), clock.today());
  // Only lessons the catalog publishes: an invented id never costs a read of the card bank.
  return {
    canReview: (lessonId) => {
      const lesson = lessonOf(lessonId);
      return lesson !== undefined && (pro || lesson.free);
    },
  };
}

/**
 * Stores the browser's time zone before anything lands on a day, so a guest's first lessons
 * count on their own date, not UTC's. A failure is reported, never raised.
 */
export async function rememberZone(userId: string, zone: string | null): Promise<void> {
  if (zone === null) return;
  try {
    await setTimeZone().run(userId, zone);
  } catch (error) {
    console.error('habit: could not store a time zone', error);
  }
}

/** Adds XP; never fails the request it rides on (a lost point is reported, not raised). */
export async function earnQuietly(userId: string, event: XpEvent, count = 1): Promise<void> {
  try {
    await earnXp().run(userId, event, count);
  } catch (error) {
    console.error('habit: could not add XP', error);
  }
}
