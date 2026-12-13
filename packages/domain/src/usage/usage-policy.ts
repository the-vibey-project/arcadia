// The Cloudflare account's free-plan limits, shared by preview and production, and when to warn
// the site owner about them (M6 usage alarms). Past a daily limit D1 queries fail rather than
// bill, so a meter warns at 70%, once per UTC day; a weekly report goes out on Mondays (UTC).
// Pure: the caller passes the usage and "now".
import type { Instant } from '../progress/interfaces/progress-policy.interface';
import type { Meter, MeterOver, Usage, UsagePolicyInterface } from './interfaces/usage.interface';

export const ALERT_AT = 0.7;

export const METERS: Readonly<
  Record<Meter, { readonly limit: number; readonly label: string; readonly per: 'day' | 'stored' }>
> = {
  requests: { limit: 100_000, label: 'Worker requests', per: 'day' },
  d1Reads: { limit: 5_000_000, label: 'D1 rows read', per: 'day' },
  d1Writes: { limit: 100_000, label: 'D1 rows written', per: 'day' },
  neurons: { limit: 10_000, label: 'Workers AI neurons', per: 'day' },
  r2Bytes: { limit: 10_000_000_000, label: 'R2 storage', per: 'stored' },
};

const ORDER = Object.keys(METERS) as Meter[];
const dayOf = (at: Instant) => at.slice(0, 10);

export class UsagePolicy implements UsagePolicyInterface {
  over(usage: Usage): MeterOver[] {
    return ORDER.flatMap((meter) => {
      const { limit } = METERS[meter];
      const used = usage[meter];
      return used >= limit * ALERT_AT
        ? [{ meter, used, limit, percent: Math.floor((used / limit) * 100) }]
        : [];
    });
  }

  alertDue(lastSent: Instant | null, now: Instant): boolean {
    return lastSent === null || dayOf(lastSent) < dayOf(now);
  }

  weeklyDue(lastSent: Instant | null, now: Instant): boolean {
    return new Date(now).getUTCDay() === 1 && this.alertDue(lastSent, now);
  }

  busiest(days: readonly Usage[]): Usage {
    const top = (meter: Meter) => Math.max(0, ...days.map((d) => d[meter]));
    return {
      requests: top('requests'),
      d1Reads: top('d1Reads'),
      d1Writes: top('d1Writes'),
      neurons: top('neurons'),
      r2Bytes: top('r2Bytes'),
    };
  }
}
