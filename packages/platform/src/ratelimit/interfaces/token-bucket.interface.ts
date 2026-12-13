/** Monotonic seconds (never goes backwards). Injected for deterministic tests. */
export type MonotonicSeconds = () => number;

export interface TokenBucketSnapshot {
  readonly name: string;
  readonly tokens: number;
  readonly budget: number;
  readonly refillPerSecond: number;
  readonly lastRefillAgeSeconds: number;
}

export interface TokenBucketInterface {
  readonly name: string;
  readonly budget: number;
  /** Take `n` tokens if available. Callers answer 429 with an empty body on `false`. */
  consume(n?: number): boolean;
  snapshot(): TokenBucketSnapshot;
}
