// The R2 budget (docs/plan.md, "Media"): the free plan stores 10 GB for the whole Cloudflare
// account, shared by every bucket on it, and the plan keeps them under 8 GB together so a
// re-encode or a new audiobook cannot tip the account into paid storage. scripts/r2-budget.ts
// reads each bucket's size with wrangler and the deploy workflows run it before uploading.

export const R2_BUDGET_BYTES = 8e9;

/** prettyBytes' decimal units, as `wrangler r2 bucket info --json` prints them. */
const UNITS: Record<string, number> = { B: 1, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
const NUMBER = /^[\d,]*\.?\d+$/;

export function parseSize(text: string): number {
  const [number = '', unitName = '', ...rest] = text.trim().split(' ');
  const unit = Object.hasOwn(UNITS, unitName) ? UNITS[unitName] : undefined;
  if (rest.length > 0 || !NUMBER.test(number) || unit === undefined) {
    throw new Error(`unrecognised bucket size: ${text}`);
  }
  return Math.round(Number(number.replaceAll(',', '')) * unit);
}

export interface BucketSize {
  readonly name: string;
  readonly bytes: number;
  readonly objects: number;
}

export interface BudgetReport {
  readonly totalBytes: number;
  /** `unmeasured`: every bucket read empty, which is what wrangler prints when it cannot read. */
  readonly verdict: 'within' | 'over' | 'unmeasured';
  readonly lines: readonly string[];
}

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(2)} GB`;

export function budgetReport(
  buckets: readonly BucketSize[],
  budget: number = R2_BUDGET_BYTES,
): BudgetReport {
  const totalBytes = buckets.reduce((sum, b) => sum + b.bytes, 0);
  const width = Math.max(...buckets.map((b) => b.name.length), 'total'.length) + 4;
  const share = Math.round((100 * totalBytes) / budget);
  const lines = [
    ...buckets.map((b) => `${b.name.padEnd(width)}${gb(b.bytes)}  ${String(b.objects)} objects`),
    `${'total'.padEnd(width)}${gb(totalBytes)}  of ${gb(budget)} (${String(share)}%)`,
  ];
  const measured = buckets.some((b) => b.bytes > 0 || b.objects > 0);
  const verdict = !measured ? 'unmeasured' : totalBytes > budget ? 'over' : 'within';
  return { totalBytes, verdict, lines };
}
