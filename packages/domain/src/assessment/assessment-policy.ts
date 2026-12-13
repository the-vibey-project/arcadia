// The final assessment's gate (spec §2): every lesson complete and 3 weekly challenges that drew
// on the book, the first of them at least 14 days ago, then at most one attempt every 24 hours.
import type { Instant } from '../progress/interfaces/progress-policy.interface';
import type {
  AssessmentPolicyInterface,
  FinalGate,
  FinalGateInput,
} from './interfaces/assessment.interface';

export const FINAL_MAX_ITEMS = 40;
/** A book that declares credits needs this many reviewed exam items (`arcadia check`). */
export const FINAL_MIN_ITEMS_FOR_CREDIT = 25;
export const CHALLENGES_TO_UNLOCK = 3;
export const RETAKE_HOURS = 24;
/**
 * A certificate takes at least 3 weeks: the final opens no sooner than
 * this long after the first counted challenge, in server time, so no time-zone setting and no
 * Sunday-to-Monday timing can shorten it (M5 Plan 6 review, I5).
 */
export const CHALLENGE_SPAN_DAYS = 14;

const RETAKE_MS = RETAKE_HOURS * 3_600_000;
const SPAN_MS = CHALLENGE_SPAN_DAYS * 86_400_000;
const later = (at: Instant, ms: number) => new Date(Date.parse(at) + ms).toISOString() as Instant;

export class AssessmentPolicy implements AssessmentPolicyInterface {
  gate(input: FinalGateInput): FinalGate {
    const { lessonsTotal, lessonsDone, challenges, firstChallengeAt, lastAttemptAt, now } = input;
    const lessonsLeft = Math.max(0, lessonsTotal - lessonsDone);
    const challengesLeft = Math.max(0, CHALLENGES_TO_UNLOCK - challenges);
    if (lessonsLeft > 0 || challengesLeft > 0) {
      return { status: 'locked', lessonsLeft, challengesLeft };
    }
    // Three challenges were counted, so the first exists.
    const opensAt = later(firstChallengeAt as Instant, SPAN_MS);
    if (opensAt > now) return { status: 'locked', lessonsLeft, challengesLeft, opensAt };
    if (lastAttemptAt !== null) {
      const until = later(lastAttemptAt, RETAKE_MS);
      if (until > now) return { status: 'wait', until };
    }
    return { status: 'open' };
  }
}
