import { describe, expect, it } from 'vitest';
import { instant, isoDate } from '@arcadia/domain';
import { D1DailyEmails } from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const NY = 'America/New_York';
const setup = () => {
  const d1 = new SqliteD1();
  const user = (id: string, verified: number) => {
    d1.db.exec(
      `insert into "user" values ('${id}', '${id}', '${id}@example.com', ${String(verified)}, null, '2026-12-01', '2026-12-01')`,
    );
  };
  user('u2', 1);
  user('u3', 0);
  user('u4', 1);
  user('u5', 1);
  d1.db.exec(`insert into learner (userId, timeZone) values
    ('u1', '${NY}'), ('u2', '${NY}'), ('u3', '${NY}'), ('u4', 'Asia/Tokyo'), ('u5', '${NY}')`);
  d1.db.exec(`update learner set dailyEmail = 0 where userId = 'u5'`);
  d1.db.exec(`update learner set lastDailyEmailDay = '2026-12-12' where userId = 'u2'`);
  d1.db.exec(`insert into activity_day values
    ('u1', '2026-12-10', 10, 1, 0), ('u1', '2026-12-11', 5, 0, 0), ('u1', '2026-09-01', 10, 1, 0)`);
  d1.db.exec(`insert into card_state values
    ('u1', 'c1', '2026-12-12T12:00:00.000Z', '{}'), ('u1', 'c2', '2026-12-13T09:00:00.000Z', '{}'),
    ('u1', 'c3', '2026-12-12T20:00:00.000Z', '{}')`);
  return { d1, store: new D1DailyEmails(d1) };
};

describe('D1DailyEmails', () => {
  it('lists the time zones of learners whose email is on', async () => {
    expect((await setup().store.zones()).sort()).toEqual(['America/New_York', 'Asia/Tokyo']);
  });

  it('reads verified learners in the zones asked for who have not had today’s email', async () => {
    const { store } = setup();
    const rows = await store.candidates(
      [
        { zone: NY, today: isoDate('2026-12-12') },
        { zone: 'Asia/Tokyo', today: isoDate('2026-12-13') },
      ],
      instant('2026-12-13T05:00:00.000Z'),
      isoDate('2026-10-13'),
      40,
    );
    expect(rows).toEqual([
      {
        userId: 'u1',
        email: 'a@example.com',
        timeZone: NY,
        today: '2026-12-12',
        streakDays: ['2026-12-10'],
        lastActiveDay: '2026-12-11',
        cardsDue: 2,
      },
    ]);
    expect(
      await store.candidates([], instant('2026-12-13T05:00:00.000Z'), isoDate('2026-10-13'), 40),
    ).toEqual([]);
  });

  it('leaves out learners with nothing to say, and keeps the most recently active within the limit', async () => {
    const { store, d1 } = setup();
    d1.db.exec(
      `insert into "user" values ('u6', 'F', 'f@example.com', 1, null, '2026-12-01', '2026-12-01')`,
    );
    d1.db.exec(`insert into learner (userId, timeZone) values ('u6', '${NY}')`);
    d1.db.exec(`insert into activity_day values ('u6', '2026-12-12', 5, 0, 0)`);
    d1.db.exec(
      `insert into "user" values ('u7', 'G', 'g@example.com', 1, null, '2026-12-01', '2026-12-01')`,
    );
    d1.db.exec(`insert into learner (userId, timeZone) values ('u7', '${NY}')`);
    d1.db.exec(`insert into card_state values ('u6', 'c1', '2026-12-12T12:00:00.000Z', '{}'),
      ('u7', 'c1', '2026-12-12T12:00:00.000Z', '{}')`);
    const zone = [{ zone: NY, today: isoDate('2026-12-12') }];
    const due = instant('2026-12-13T05:00:00.000Z');
    const since = isoDate('2026-10-13');
    const all = await store.candidates(zone, due, since, 40);
    expect(all.map((r) => r.userId)).toEqual(['u6', 'u1', 'u7']);
    expect(all[2]).toMatchObject({ lastActiveDay: null, streakDays: [] });
    expect((await store.candidates(zone, due, since, 1)).map((r) => r.userId)).toEqual(['u6']);
  });

  it('counts the day’s reserved emails and marks who got one', async () => {
    const { store } = setup();
    expect(await store.sentOn(isoDate('2026-12-12'))).toBe(0);
    await store.reserve(isoDate('2026-12-12'), 3);
    await store.reserve(isoDate('2026-12-12'), 2);
    expect(await store.sentOn(isoDate('2026-12-12'))).toBe(5);
    await store.markSent([{ userId: 'u1', day: isoDate('2026-12-12') }]);
    const again = await store.candidates(
      [{ zone: NY, today: isoDate('2026-12-12') }],
      instant('2026-12-13T05:00:00.000Z'),
      isoDate('2026-10-13'),
      40,
    );
    expect(again).toEqual([]);
    await store.markSent([]);
  });

  it('turns the email off and on, for a learner with or without a row', async () => {
    const { store, d1 } = setup();
    expect(await store.dailyEmail('u1')).toBe(true);
    await store.setDailyEmail('u1', false);
    expect(await store.dailyEmail('u1')).toBe(false);
    d1.db.exec(
      `insert into "user" values ('u9', 'N', 'n@example.com', 1, null, '2026-12-01', '2026-12-01')`,
    );
    expect(await store.dailyEmail('u9')).toBe(true);
    await store.setDailyEmail('u9', false);
    expect(await store.dailyEmail('u9')).toBe(false);
    await store.setDailyEmail('u9', true);
    expect(await store.dailyEmail('u9')).toBe(true);
  });
});
