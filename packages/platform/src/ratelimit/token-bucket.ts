// Port of vibey_bootstrap.ratelimit.TokenBucket and its presets.
// On a Worker an instance lives per isolate, so this bounds bursts per isolate; that is
// the same guarantee the Python bucket gives per process.
import type {
  MonotonicSeconds,
  TokenBucketInterface,
  TokenBucketSnapshot,
} from './interfaces/token-bucket.interface';

const defaultMonotonic: MonotonicSeconds = () => performance.now() / 1000;

export class TokenBucket implements TokenBucketInterface {
  readonly name: string;
  readonly budget: number;
  readonly #refill: number;
  readonly #now: MonotonicSeconds;
  #tokens: number;
  #last: number;

  constructor(options: {
    budget: number;
    refillPerSecond: number;
    name?: string;
    now?: MonotonicSeconds;
  }) {
    if (options.budget < 0 || options.refillPerSecond < 0) {
      throw new RangeError('budget and refillPerSecond must be non-negative');
    }
    this.name = options.name ?? 'bucket';
    this.budget = options.budget;
    this.#refill = options.refillPerSecond;
    this.#now = options.now ?? defaultMonotonic;
    this.#tokens = options.budget;
    this.#last = this.#now();
  }

  consume(n = 1): boolean {
    const now = this.#now();
    const elapsed = Math.max(0, now - this.#last);
    this.#last = now;
    this.#tokens = Math.min(this.budget, this.#tokens + elapsed * this.#refill);
    if (this.#tokens < n) return false;
    this.#tokens -= n;
    return true;
  }

  snapshot(): TokenBucketSnapshot {
    return {
      name: this.name,
      tokens: this.#tokens,
      budget: this.budget,
      refillPerSecond: this.#refill,
      lastRefillAgeSeconds: Math.round((this.#now() - this.#last) * 1000) / 1000,
    };
  }
}

/** 240 burst, 4/s: the Python `webhook_bucket` preset (Stripe webhooks). */
export const webhookBucket = (name = 'webhook', now?: MonotonicSeconds): TokenBucket =>
  new TokenBucket({ budget: 240, refillPerSecond: 4, name, ...(now ? { now } : {}) });

/** 30 burst, 0.5/s: the Python `admin_bucket` preset. */
export const adminBucket = (name = 'admin', now?: MonotonicSeconds): TokenBucket =>
  new TokenBucket({ budget: 30, refillPerSecond: 0.5, name, ...(now ? { now } : {}) });
