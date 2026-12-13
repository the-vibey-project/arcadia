/** A UTC instant as `YYYY-MM-DDTHH:MM:SS.sssZ`. The domain never reads a clock. */
export type Instant = string & { readonly __brand: 'Instant' };

/** One finished lesson: the lesson's `book/chapter/lesson` id and when it was first finished. */
export interface Completion {
  readonly lessonId: string;
  readonly completedAt: Instant;
}

/** A completion as it arrives from a browser: shape-checked, nothing else trusted yet. */
export interface CompletionClaim {
  readonly lessonId: string;
  readonly completedAt: string;
}

export interface ProgressPolicyInterface {
  /**
   * The claims worth storing: well-formed lesson ids and instants, a future instant pulled
   * back to `now`, one entry per lesson (the earliest), at most `MAX_COMPLETIONS`.
   */
  accept(claims: readonly CompletionClaim[], now: Instant): Completion[];
  /** Union of two sets of completions, keeping each lesson's earliest finish. */
  merge(a: readonly Completion[], b: readonly Completion[]): Completion[];
}
