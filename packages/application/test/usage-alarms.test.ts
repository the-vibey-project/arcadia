import { describe, expect, it } from 'vitest';
import { instant, type Instant, type IsoDate, type Usage } from '@arcadia/domain';
import { CheckUsage, USAGE_WEEKLY } from '../src';
import type {
  EmailMessage,
  EmailSenderInterface,
  NoticeLogInterface,
  UsageMeterInterface,
} from '../src';

const quiet: Usage = { requests: 0, d1Reads: 0, d1Writes: 0, neurons: 0, r2Bytes: 0 };
const SATURDAY = instant('2026-12-12T15:00:00.000Z');
const MONDAY = instant('2026-12-14T08:00:00.000Z');

class Log implements NoticeLogInterface {
  sent = new Map<string, Instant>();
  lastSent(kind: string): Promise<Instant | null> {
    return Promise.resolve(this.sent.get(kind) ?? null);
  }
  recordSent(kind: string, at: Instant): Promise<void> {
    this.sent.set(kind, at);
    return Promise.resolve();
  }
}

class Outbox implements EmailSenderInterface {
  sent: EmailMessage[] = [];
  failing = false;
  send(message: EmailMessage): Promise<void> {
    if (this.failing) return Promise.reject(new Error('brevo: 502'));
    this.sent.push(message);
    return Promise.resolve();
  }
}

class Meter implements UsageMeterInterface {
  asked: [IsoDate, IsoDate][] = [];
  constructor(private readonly byDay: Record<string, Partial<Usage>>) {}
  days(from: IsoDate, to: IsoDate): Promise<ReadonlyMap<IsoDate, Usage>> {
    this.asked.push([from, to]);
    const out = new Map<IsoDate, Usage>();
    for (const [day, usage] of Object.entries(this.byDay)) {
      if (day >= from && day <= to) out.set(day as IsoDate, { ...quiet, ...usage });
    }
    return Promise.resolve(out);
  }
}

function check(meter: Meter, now: Instant, log = new Log(), outbox = new Outbox()) {
  const errors: unknown[] = [];
  const run = new CheckUsage(
    meter,
    log,
    outbox,
    { now: () => now },
    { to: 'owner@example.com' },
    (_m, e) => {
      errors.push(e);
    },
  );
  return { run: () => run.run(), log, outbox, errors };
}

describe('CheckUsage', () => {
  it('sends nothing on a quiet day that is not a Monday, asking only for today', async () => {
    const meter = new Meter({ '2026-12-12': { requests: 6_739 } });
    const c = check(meter, SATURDAY);
    expect(await c.run()).toEqual({ alerts: 0, failed: 0, weekly: 'not_due' });
    expect(meter.asked).toEqual([['2026-12-12', '2026-12-12']]);
    expect(c.outbox.sent).toEqual([]);
  });

  it('warns once per meter past 70% with the count, the limit and the hours to the reset', async () => {
    const meter = new Meter({ '2026-12-12': { neurons: 7_250, r2Bytes: 8_000_000_000 } });
    const c = check(meter, SATURDAY);
    expect(await c.run()).toEqual({ alerts: 2, failed: 0, weekly: 'not_due' });
    const [neurons, r2] = c.outbox.sent;
    expect(neurons?.to).toBe('owner@example.com');
    expect(neurons?.subject).toBe('Workers AI neurons at 72% of the free limit');
    expect(neurons?.text).toContain('Workers AI neurons today: 7,250 of 10,000 (72%).');
    expect(neurons?.text).toContain('resets at 00:00 UTC, in 9 hours');
    expect(r2?.subject).toBe('R2 storage at 80% of the free limit');
    expect(r2?.text).toContain('R2 storage: 8.00 GB of 10.00 GB (80%).');
    expect(r2?.text).not.toContain('resets');
    expect(c.log.sent.get('usage:neurons')).toBe(SATURDAY);
    // The next hour, the same day: nothing new.
    expect(await c.run()).toEqual({ alerts: 0, failed: 0, weekly: 'not_due' });
  });

  it('says "1 hour" in the last hour before the reset', async () => {
    const c = check(
      new Meter({ '2026-12-12': { requests: 80_000 } }),
      instant('2026-12-12T23:30:00.000Z'),
    );
    await c.run();
    expect(c.outbox.sent[0]?.text).toContain('resets at 00:00 UTC, in 1 hour.');
  });

  it('records nothing when the send fails, so the next hour tries again', async () => {
    const c = check(new Meter({ '2026-12-12': { d1Reads: 4_000_000 } }), SATURDAY);
    c.outbox.failing = true;
    expect(await c.run()).toEqual({ alerts: 0, failed: 1, weekly: 'not_due' });
    expect(c.log.sent.size).toBe(0);
    expect(c.errors).toHaveLength(1);
  });

  it("sends Monday's report from the busiest of the previous seven days, saying $0", async () => {
    const meter = new Meter({
      '2026-12-07': { requests: 1_000 },
      '2026-12-11': { requests: 22_027 },
      '2026-12-12': { neurons: 5_496, r2Bytes: 1_293_701_166 },
      '2026-12-14': { requests: 50 },
    });
    const c = check(meter, MONDAY);
    expect(await c.run()).toEqual({ alerts: 0, failed: 0, weekly: 'sent' });
    expect(meter.asked).toContainEqual(['2026-12-07', '2026-12-13']);
    const [report] = c.outbox.sent;
    expect(report?.subject).toBe('Free-plan usage, week to 2026-12-13: still $0');
    expect(report?.text).toContain('Worker requests: busiest day 22,027 of 100,000 (22%).');
    expect(report?.text).toContain('Workers AI neurons: busiest day 5,496 of 10,000 (54%).');
    expect(report?.text).toContain('R2 storage: 1.29 GB of 10.00 GB (12%).');
    expect(report?.text).toContain('Still on the free plan: $0.');
    expect(c.log.sent.get(USAGE_WEEKLY)).toBe(MONDAY);
    expect((await c.run()).weekly).toBe('not_due');
  });

  it('says when a limit was reached during the week', async () => {
    const c = check(new Meter({ '2026-12-10': { d1Writes: 100_000 } }), MONDAY);
    await c.run();
    expect(c.outbox.sent[0]?.subject).toBe(
      'Free-plan usage, week to 2026-12-13: a limit was reached',
    );
    expect(c.outbox.sent[0]?.text).toContain('A limit was reached: requests past it failed.');
  });

  it('reports a failed weekly send without recording it', async () => {
    const c = check(new Meter({}), MONDAY);
    c.outbox.failing = true;
    expect((await c.run()).weekly).toBe('failed');
    expect(c.log.sent.size).toBe(0);
  });

  it('draws the alert as one amber meter, with the same lines as the text', async () => {
    const c = check(new Meter({ '2026-12-12': { neurons: 9_000 } }), SATURDAY);
    await c.run();
    const html = c.outbox.sent[0]?.html ?? '';
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Workers AI neurons at 90%.</h1>');
    expect(html).toContain('>Workers AI neurons today</td>');
    expect(html).toContain('9,000 of 10,000 &middot; <strong class="amber"');
    expect(html).toContain('width:90%');
    expect(html).toContain('The daily allowance resets at 00:00 UTC');
    expect(html).toContain('For the site owner only. It names no learner and no work.');
  });

  it("draws Monday's report as a meter for each limit, headed by the verdict", async () => {
    const meter = new Meter({ '2026-12-11': { requests: 22_027 } });
    const c = check(meter, MONDAY);
    await c.run();
    const html = c.outbox.sent[0]?.html ?? '';
    expect(html).toContain('Still $0.</h1>');
    expect(html).toContain('Week to 2026-12-13');
    expect(html.match(/height:8px;border-radius:99px;background/g)).toHaveLength(5);
    expect(html).toContain('22,027 of 100,000 &middot;');
    const reached = check(new Meter({ '2026-12-10': { d1Writes: 100_000 } }), MONDAY);
    await reached.run();
    expect(reached.outbox.sent[0]?.html).toContain('A limit was reached.</h1>');
  });
});
