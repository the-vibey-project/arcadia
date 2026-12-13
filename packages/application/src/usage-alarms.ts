// The usage alarms (M6), run by the production Worker's hourly Cron Trigger: a meter at 70% of
// the account's free limit emails the site owner once that UTC day, and on Mondays (UTC) a report
// gives each meter's busiest day of the past week. Counts only; a failed send is logged and not
// recorded, so the next hour tries again.
import {
  METERS,
  UsagePolicy,
  addDays,
  isoDate,
  type Instant,
  type Meter,
  type MeterOver,
  type Usage,
} from '@arcadia/domain';
import type { EmailMessage, EmailSenderInterface } from './interfaces/account-ports.interface';
import type { NoticeLogInterface, UsageMeterInterface } from './interfaces/notice-ports.interface';
import { EmailKit, OWNER_ONLY } from './email/email-kit';
import type { EmailKitInterface } from './email/interfaces/email-kit.interface';

export const USAGE_WEEKLY = 'usage:weekly';
const kindOf = (meter: Meter) => `usage:${meter}`;

export interface UsageAlarmOutcome {
  readonly alerts: number;
  readonly failed: number;
  readonly weekly: 'not_due' | 'sent' | 'failed';
}

const ZERO: Usage = { requests: 0, d1Reads: 0, d1Writes: 0, neurons: 0, r2Bytes: 0 };
const HOUR_MS = 3_600_000;

const amount = (meter: Meter, n: number) =>
  meter === 'r2Bytes' ? `${(n / 1e9).toFixed(2)} GB` : n.toLocaleString('en-US');
const percent = (meter: Meter, used: number) => Math.floor((used / METERS[meter].limit) * 100);
const share = (meter: Meter, used: number) =>
  `${amount(meter, used)} of ${amount(meter, METERS[meter].limit)} (${String(percent(meter, used))}%)`;
/** One meter's bar in the email design system. */
const bar = (kit: EmailKitInterface, meter: Meter, used: number, label: string) =>
  kit.meter({
    label,
    used: amount(meter, used),
    limit: amount(meter, METERS[meter].limit),
    percent: percent(meter, used),
  });

export class CheckUsage {
  constructor(
    private readonly meter: UsageMeterInterface,
    private readonly log: NoticeLogInterface,
    private readonly sender: EmailSenderInterface,
    private readonly clock: { now(): Instant },
    private readonly config: { readonly to: string },
    private readonly logError: (message: string, error: unknown) => void,
    private readonly policy = new UsagePolicy(),
    /** The email design system, in the site's brand. */
    private readonly kit: EmailKitInterface = new EmailKit(),
  ) {}

  async run(): Promise<UsageAlarmOutcome> {
    const now = this.clock.now();
    const today = isoDate(now.slice(0, 10));
    const usage = (await this.meter.days(today, today)).get(today) ?? ZERO;
    let alerts = 0;
    let failed = 0;
    for (const over of this.policy.over(usage)) {
      if (!this.policy.alertDue(await this.log.lastSent(kindOf(over.meter)), now)) continue;
      if (await this.send(this.alert(over, now), `the ${over.meter} alert`)) {
        await this.log.recordSent(kindOf(over.meter), now);
        alerts += 1;
      } else failed += 1;
    }
    return { alerts, failed, weekly: await this.weekly(today, now) };
  }

  private async weekly(today: ReturnType<typeof isoDate>, now: Instant) {
    if (!this.policy.weeklyDue(await this.log.lastSent(USAGE_WEEKLY), now)) return 'not_due';
    const last = addDays(today, -1);
    const days = await this.meter.days(addDays(today, -7), last);
    const top = this.policy.busiest([...days.values()]);
    const reached = (Object.keys(METERS) as Meter[]).some((m) => top[m] >= METERS[m].limit);
    const lines = [
      ...(Object.keys(METERS) as Meter[]).map((m) =>
        METERS[m].per === 'day'
          ? `${METERS[m].label}: busiest day ${share(m, top[m])}.`
          : `${METERS[m].label}: ${share(m, top[m])}.`,
      ),
      reached
        ? 'A limit was reached: requests past it failed. Consider the $5 Workers Paid plan.'
        : 'Still on the free plan: $0.',
      'Preview and production share these allowances. This report comes every Monday.',
    ];
    const subject = `Free-plan usage, week to ${last}: ${reached ? 'a limit was reached' : 'still $0'}`;
    const body = [
      this.kit.eyebrow(`Week to ${last}`),
      this.kit.heading(reached ? 'A limit was reached.' : 'Still $0.'),
      this.kit.paragraph(
        'Each bar is that meter’s busiest day of the week; storage is its largest.',
      ),
      ...(Object.keys(METERS) as Meter[]).map((m) => bar(this.kit, m, top[m], METERS[m].label)),
      ...lines.slice(-2).map((line) => this.kit.paragraph(line)),
    ];
    if (!(await this.send(this.message(subject, lines, body), 'the weekly usage report')))
      return 'failed';
    await this.log.recordSent(USAGE_WEEKLY, now);
    return 'sent';
  }

  private alert(over: MeterOver, now: Instant): EmailMessage {
    const { label, per } = METERS[over.meter];
    const hours = Math.ceil(
      (Date.parse(`${addDays(isoDate(now.slice(0, 10)), 1)}T00:00:00.000Z`) - Date.parse(now)) /
        HOUR_MS,
    );
    const lines = [
      `${label}${per === 'day' ? ' today' : ''}: ${share(over.meter, over.used)}.`,
      per === 'day'
        ? `The daily allowance resets at 00:00 UTC, in ${String(hours)} hour${hours === 1 ? '' : 's'}. Past the limit, requests fail rather than bill.`
        : 'Storage does not reset: delete objects or move to the $5 Workers Paid plan before 10 GB.',
      'Preview and production share this allowance. This note comes at most once a day per meter and names no learner.',
    ];
    const body = [
      this.kit.eyebrow('Usage alarm'),
      this.kit.heading(`${label} at ${String(over.percent)}%.`),
      bar(this.kit, over.meter, over.used, `${label}${per === 'day' ? ' today' : ''}`),
      ...lines.slice(1).map((line) => this.kit.paragraph(line)),
    ];
    return this.message(`${label} at ${String(over.percent)}% of the free limit`, lines, body);
  }

  private message(subject: string, lines: readonly string[], body: string[]): EmailMessage {
    return {
      to: this.config.to,
      subject,
      text: lines.join('\n\n'),
      html: this.kit.page({
        title: subject,
        preheader: lines.join(' '),
        kicker: 'Usage',
        body: body.join('\n'),
        footer: this.kit.footer([OWNER_ONLY]),
      }),
    };
  }

  private async send(message: EmailMessage, what: string): Promise<boolean> {
    try {
      await this.sender.send(message);
      return true;
    } catch (error) {
      this.logError(`usage alarms: ${what} was not sent; trying again next hour`, error);
      return false;
    }
  }
}
