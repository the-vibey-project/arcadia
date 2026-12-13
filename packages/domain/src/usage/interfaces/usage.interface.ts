import type { Instant } from '../../progress/interfaces/progress-policy.interface';

/** One UTC day of the Cloudflare account's free-plan meters (R2: bytes stored that day). */
export interface Usage {
  readonly requests: number;
  readonly d1Reads: number;
  readonly d1Writes: number;
  readonly neurons: number;
  readonly r2Bytes: number;
}

export type Meter = keyof Usage;

export interface MeterOver {
  readonly meter: Meter;
  readonly used: number;
  readonly limit: number;
  /** Whole percent of the limit. */
  readonly percent: number;
}

export interface UsagePolicyInterface {
  over(usage: Usage): MeterOver[];
  alertDue(lastSent: Instant | null, now: Instant): boolean;
  weeklyDue(lastSent: Instant | null, now: Instant): boolean;
  busiest(days: readonly Usage[]): Usage;
}
