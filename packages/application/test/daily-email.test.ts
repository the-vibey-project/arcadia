import { describe, expect, it } from 'vitest';
import { instant, isoDate, type Instant, type IsoDate } from '@arcadia/domain';
import { SendDailyEmails } from '../src';
import type {
  DailyEmailClockInterface,
  DailyEmailRow,
  DailyEmailStoreInterface,
  EmailMessage,
  EmailSenderInterface,
  ZoneDay,
} from '../src';

const NOW = instant('2026-12-12T13:30:00.000Z');
const HOURS: Record<string, number> = { 'America/New_York': 8, 'Asia/Tokyo': 22, UTC: 13 };
const dayCalls: string[] = [];
const clock: DailyEmailClockInterface = {
  now: () => NOW,
  localDay: (_at, zone) => {
    dayCalls.push(zone);
    return isoDate(zone === 'Asia/Tokyo' ? '2026-12-13' : '2026-12-12');
  },
  localHour: (_at, zone) => HOURS[zone] ?? 13,
};

const row = (userId: string, over: Partial<DailyEmailRow> = {}): DailyEmailRow => ({
  userId,
  email: `${userId}@example.com`,
  timeZone: 'America/New_York',
  today: isoDate('2026-12-12'),
  streakDays: [isoDate('2026-12-10'), isoDate('2026-12-11')],
  lastActiveDay: isoDate('2026-12-11'),
  cardsDue: 2,
  ...over,
});

class Store implements DailyEmailStoreInterface {
  events: string[] = [];
  asked: { zones: readonly ZoneDay[]; dueBefore: Instant; since: IsoDate; limit: number } | null =
    null;
  constructor(
    private readonly rows: DailyEmailRow[],
    private readonly sent = 0,
  ) {}
  zones() {
    return Promise.resolve(['America/New_York', 'Asia/Tokyo']);
  }
  candidates(zones: readonly ZoneDay[], dueBefore: Instant, since: IsoDate, limit: number) {
    this.asked = { zones, dueBefore, since, limit };
    return Promise.resolve(this.rows);
  }
  sentOn(day: IsoDate) {
    this.events.push(`sentOn ${day}`);
    return Promise.resolve(this.sent);
  }
  reserve(day: IsoDate, n: number) {
    this.events.push(`reserve ${day} ${String(n)}`);
    return Promise.resolve();
  }
  markSent(sent: readonly { userId: string; day: IsoDate }[]) {
    this.events.push(`markSent ${sent.map((s) => `${s.userId}@${s.day}`).join(',')}`);
    return Promise.resolve();
  }
  setDailyEmail() {
    return Promise.resolve();
  }
  dailyEmail() {
    return Promise.resolve(true);
  }
}

class Outbox implements EmailSenderInterface {
  sent: EmailMessage[] = [];
  constructor(
    private readonly store: Store,
    private readonly refuse: string[] = [],
  ) {}
  send(message: EmailMessage) {
    this.store.events.push(`send ${message.to}`);
    if (this.refuse.includes(message.to)) return Promise.reject(new Error('brevo: 400'));
    this.sent.push(message);
    return Promise.resolve();
  }
}

function sender(store: Store, refuse: string[] = []) {
  const outbox = new Outbox(store, refuse);
  const errors: unknown[] = [];
  const send = new SendDailyEmails(
    store,
    outbox,
    clock,
    {
      origin: 'https://learn.example',
      unsubscribe: (userId) =>
        Promise.resolve(`https://learn.example/api/email/unsubscribe?t=${userId}`),
    },
    (message, error) => errors.push([message, error]),
  );
  return { send, outbox, errors };
}

describe('SendDailyEmails', () => {
  it('asks only for learners whose local hour is in the morning window', async () => {
    const store = new Store([]);
    await sender(store).send.run();
    expect(store.asked?.zones).toEqual([{ zone: 'America/New_York', today: '2026-12-12' }]);
    expect(store.asked?.dueBefore).toBe('2026-12-13T05:30:00.000Z');
    expect(store.asked?.since).toBe('2026-10-13');
    expect(store.asked?.limit).toBe(40);
  });

  it('asks for no more learners than the day has room for, and dates each zone once', async () => {
    const store = new Store(
      Array.from({ length: 5 }, (_, i) => row(`u${String(i)}`)),
      100,
    );
    dayCalls.length = 0;
    await sender(store).send.run();
    expect(store.asked?.limit).toBe(8);
    expect(dayCalls.sort()).toEqual(['America/New_York', 'UTC']);
  });

  it('reads nothing more when no zone is in its morning', async () => {
    const store = new Store([row('a')]);
    const late = new SendDailyEmails(
      store,
      new Outbox(store),
      { ...clock, localHour: () => 13 },
      { origin: 'https://x', unsubscribe: () => Promise.resolve('https://x/u') },
      () => undefined,
    );
    expect(await late.run()).toEqual({ considered: 0, sent: 0, failed: 0 });
    expect(store.events).toEqual([]);
  });

  it('reserves the day’s count before sending, and marks only the learners it reached', async () => {
    const store = new Store([row('a'), row('b'), row('quiet', { cardsDue: 0, streakDays: [] })]);
    const { send, errors } = sender(store, ['b@example.com']);
    expect(await send.run()).toEqual({ considered: 3, sent: 1, failed: 1 });
    expect(store.events).toEqual([
      'sentOn 2026-12-12',
      'reserve 2026-12-12 2',
      'send a@example.com',
      'send b@example.com',
      'markSent a@2026-12-12',
    ]);
    expect(errors).toHaveLength(1);
  });

  it('marks no one when every send fails', async () => {
    const store = new Store([row('b')]);
    expect(await sender(store, ['b@example.com']).send.run()).toEqual({
      considered: 1,
      sent: 0,
      failed: 1,
    });
    expect(store.events).toEqual([
      'sentOn 2026-12-12',
      'reserve 2026-12-12 1',
      'send b@example.com',
    ]);
  });

  it('sends the streak, the cards due and two links, with one-click unsubscribe', async () => {
    const store = new Store([row('a')]);
    const { send, outbox } = sender(store);
    await send.run();
    const [mail] = outbox.sent;
    expect(mail?.to).toBe('a@example.com');
    expect(mail?.subject).toBe('2 cards are due for review today');
    expect(mail?.text).toBe(
      [
        'Your streak is 2 days. A lesson or a review today keeps it going.',
        '2 cards are due for review today.',
        'Your daily review: https://learn.example/review',
        'Stop these emails: https://learn.example/api/email/unsubscribe?t=a',
      ].join('\n\n'),
    );
    const html = mail?.html ?? '';
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<a href="https://learn.example/review" style=');
    expect(html).toContain('Start today&#39;s review&nbsp;&rarr;');
    expect(html).toContain('Your cards are ready.</h1>');
    // One line under the heading; the tiles carry the cards due.
    expect(html).toContain('Your streak is 2 days. A lesson or a review today keeps it going.</p>');
    expect(html).not.toContain('2 cards are due for review today.</p>');
    expect(html).toContain('Saturday · 12 Dec');
    expect(html).toContain('>Day streak</div>');
    expect(html).toContain('>Cards due</div>');
    expect(html).not.toContain('New grade');
    expect(html).toContain('<a href="https://learn.example/account"');
    expect(html).toContain('<a href="https://learn.example/api/email/unsubscribe?t=a"');
    expect(html).toContain('>Stop these emails</a>');
    // The week strip: streak 2, not yet today, so Thursday and Friday kept and today waiting.
    expect(html.match(/&#10003;<\/div>/g)).toHaveLength(2);
    expect(mail?.headers).toEqual({
      'List-Unsubscribe': '<https://learn.example/api/email/unsubscribe?t=a>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  });

  it('leads with what is there: cards with no streak, a kept day, or a streak alone', async () => {
    const store = new Store([
      row('cards', { streakDays: [], lastActiveDay: null, cardsDue: 3 }),
      row('kept', {
        streakDays: [isoDate('2026-12-11'), isoDate('2026-12-12')],
        lastActiveDay: isoDate('2026-12-12'),
        cardsDue: 1,
      }),
      row('streak', { cardsDue: 0 }),
    ]);
    const { send, outbox } = sender(store);
    await send.run();
    const html = (id: string) => outbox.sent.find((m) => m.to === `${id}@example.com`)?.html ?? '';
    expect(html('cards')).toContain('Your cards are ready.</h1>');
    expect(html('cards')).not.toContain('>Day streak</div>');
    expect(html('cards')).not.toContain('&#10003;');
    expect(html('kept')).toContain('Kept today');
    expect(html('kept')).toContain('&#128293;</div>');
    expect(html('streak')).toContain('Keep the fire going.</h1>');
    expect(html('streak')).toContain('Not yet today');
    expect(html('streak')).not.toContain('>Cards due</div>');
  });

  it('sends nothing, and reserves nothing, when the day’s cap is spent', async () => {
    const store = new Store([row('a')], 108);
    expect(await sender(store).send.run()).toEqual({ considered: 0, sent: 0, failed: 0 });
    expect(store.events).toEqual(['sentOn 2026-12-12']);
    expect(store.asked).toBeNull();
  });
});
