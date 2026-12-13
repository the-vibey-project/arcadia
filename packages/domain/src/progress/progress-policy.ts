// What a learner's progress is: the set of lessons they finished, each with the moment they
// first finished it. Browsers send their own record (guest progress made before sign-in, or a
// lesson finished just now), so nothing they claim is trusted: lesson ids must have the
// catalog's `book/chapter/lesson` shape, instants must be real UTC instants, and a claim from
// the future is pulled back to the present. Finishing a lesson twice keeps the first time.
import type {
  Completion,
  CompletionClaim,
  Instant,
  ProgressPolicyInterface,
} from './interfaces/progress-policy.interface';

/** Far above the catalog's lesson count, low enough that one request stays a small write. */
export const MAX_COMPLETIONS = 2000;

const SEGMENT = /^[a-z0-9][a-z0-9-]*$/;
const MAX_LESSON_ID = 240;
const SECONDS = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d/;
const FRACTION = /^\.\d{1,9}$/;

const isLessonId = (id: string) => {
  const parts = id.split('/');
  return id.length <= MAX_LESSON_ID && parts.length === 3 && parts.every((p) => SEGMENT.test(p));
};

/**
 * A UTC instant in the one fixed-width form, so instants order correctly as strings:
 * `…:05Z` and `…:05.000Z` are the same moment but sort apart until both have milliseconds.
 */
export function instant(value: string): Instant {
  const rest = value.slice(19, -1);
  if (!SECONDS.test(value) || !value.endsWith('Z') || (rest !== '' && !FRACTION.test(rest)))
    throw new RangeError(`not a UTC instant: ${JSON.stringify(value)}`);
  const millis = rest.slice(1).padEnd(3, '0').slice(0, 3);
  return `${value.slice(0, 19)}.${millis}Z` as Instant;
}

const tryInstant = (value: string): Instant | undefined => {
  try {
    return instant(value);
  } catch {
    return undefined;
  }
};

export class ProgressPolicy implements ProgressPolicyInterface {
  accept(claims: readonly CompletionClaim[], now: Instant): Completion[] {
    const accepted: Completion[] = [];
    for (const claim of claims) {
      if (!isLessonId(claim.lessonId)) continue;
      const at = tryInstant(claim.completedAt);
      if (at === undefined) continue;
      accepted.push({ lessonId: claim.lessonId, completedAt: at > now ? now : at });
    }
    return this.merge(accepted, []).slice(0, MAX_COMPLETIONS);
  }

  merge(a: readonly Completion[], b: readonly Completion[]): Completion[] {
    const earliest = new Map<string, Instant>();
    for (const { lessonId, completedAt } of [...a, ...b]) {
      const seen = earliest.get(lessonId);
      if (seen === undefined || completedAt < seen) earliest.set(lessonId, completedAt);
    }
    return [...earliest]
      .map(([lessonId, completedAt]) => ({ lessonId, completedAt }))
      .sort((x, y) =>
        x.completedAt === y.completedAt
          ? cmp(x.lessonId, y.lessonId)
          : cmp(x.completedAt, y.completedAt),
      );
  }
}

const cmp = (x: string, y: string) => (x < y ? -1 : 1);
