import { describe, expect, it } from 'vitest';
import { instant, isoDate } from '@arcadia/domain';
import {
  D1Activity,
  D1CardStates,
  D1Learners,
  R2CardBank,
  SystemClock,
  TsFsrsScheduler,
} from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const day = isoDate('2026-12-12');

describe('D1Activity', () => {
  it('keeps one row a day, summing XP; the day counts once anything counted it', async () => {
    const activity = new D1Activity(new SqliteD1());
    await activity.add('u1', day, 5, false);
    expect(await activity.days('u1')).toEqual([{ day, xp: 5, streak: false, reviews: 0 }]);
    await activity.add('u1', day, 10, true);
    await activity.add('u1', day, 5, false);
    await activity.add('u1', isoDate('2026-12-11'), 1, true);
    expect(await activity.days('u1')).toEqual([
      { day: '2026-12-11', xp: 1, streak: true, reviews: 0 },
      { day, xp: 20, streak: true, reviews: 0 },
    ]);
    expect(await activity.days('someone-else')).toEqual([]);
  });
});

describe('D1Activity, reviews', () => {
  it('counts reviewed cards per day apart from XP', async () => {
    const activity = new D1Activity(new SqliteD1());
    await activity.add('u1', day, 3, true, 3);
    await activity.add('u1', day, 10, true);
    expect(await activity.reviewsOn('u1', day)).toBe(3);
    expect(await activity.reviewsOn('u1', isoDate('2026-12-13'))).toBe(0);
    expect((await activity.days('u1')).map((d) => d.reviews)).toEqual([3]);
  });
});

describe('D1CardStates, per book', () => {
  it('lists one book’s known cards in one query and forgets cards in one batch', async () => {
    const d1 = new SqliteD1();
    const states = new D1CardStates(d1);
    const at = instant('2026-12-12T00:00:00.000Z');
    await states.save('u1', [
      { cardId: 'b/c/l#00000001', due: at, fsrs: '{}' },
      { cardId: 'b/c/m#00000002', due: at, fsrs: '{}' },
      { cardId: 'bb/c/l#00000003', due: at, fsrs: '{}' },
    ]);
    expect([...(await states.known('u1', 'b'))].sort()).toEqual([
      'b/c/l#00000001',
      'b/c/m#00000002',
    ]);
    await states.forget('u1', ['b/c/l#00000001']);
    await states.forget('u1', []);
    expect([...(await states.known('u1', 'b'))]).toEqual(['b/c/m#00000002']);
    expect(d1.batches).toEqual([1, 1]);
  });
});

describe('D1CardStates', () => {
  it('saves in one batch, lists due cards oldest first, and reads by id', async () => {
    const d1 = new SqliteD1();
    const states = new D1CardStates(d1);
    const card = (cardId: string, due: string) => ({
      cardId,
      due: instant(due),
      fsrs: `{"${cardId}":1}`,
    });
    await states.save('u1', [
      card('b/c/l#00000001', '2026-12-11T00:00:00.000Z'),
      card('b/c/l#00000002', '2026-12-10T00:00:00.000Z'),
      card('b/c/l#00000003', '2026-12-30T00:00:00.000Z'),
    ]);
    expect(d1.batches).toEqual([1]);
    const due = await states.due('u1', instant('2026-12-12T00:00:00Z'), 5);
    expect(due.map((c) => c.cardId)).toEqual(['b/c/l#00000002', 'b/c/l#00000001']);
    expect((await states.due('u1', instant('2026-12-12T00:00:00Z'), 1)).length).toBe(1);
    await states.save('u1', [card('b/c/l#00000001', '2026-12-20T00:00:00.000Z')]);
    const got = await states.get('u1', ['b/c/l#00000001', 'b/c/l#99999999']);
    expect([...got.keys()]).toEqual(['b/c/l#00000001']);
    expect(got.get('b/c/l#00000001')?.due).toBe('2026-12-20T00:00:00.000Z');
    expect((await states.get('u1', [])).size).toBe(0);
    await states.save('u1', []);
    expect(d1.batches).toEqual([1, 1]);
  });
});

describe('D1Learners', () => {
  it('stores, reads and overwrites a time zone', async () => {
    const learners = new D1Learners(new SqliteD1());
    expect(await learners.timeZone('u1')).toBeNull();
    await learners.setTimeZone('u1', 'Europe/London');
    await learners.setTimeZone('u1', 'America/New_York');
    expect(await learners.timeZone('u1')).toBe('America/New_York');
  });
});

describe('TsFsrsScheduler', () => {
  it('schedules a new card into the future, and a forgotten card sooner than an easy one', async () => {
    const fsrs = new TsFsrsScheduler();
    const now = instant('2026-12-12T12:00:00Z');
    const first = await fsrs.next(null, 3, now);
    expect(first.due > now).toBe(true);
    const later = instant('2026-12-20T12:00:00Z');
    const again = await fsrs.next(first.fsrs, 1, later);
    const easy = await fsrs.next(first.fsrs, 4, later);
    expect(again.due < easy.due).toBe(true);
    expect(JSON.parse(easy.fsrs)).toMatchObject({ reps: 2 });
    // The model is pinned, so a library default changing cannot reinterpret stored states.
    expect(TsFsrsScheduler.MODEL).toBe('FSRS-7');
  });
});

describe('SystemClock as the learner clock', () => {
  it('gives the local date in a zone, and the UTC date for a zone it cannot use', () => {
    const clock = new SystemClock();
    const at = instant('2026-12-12T03:00:00Z');
    expect(clock.localDay(at, 'America/New_York')).toBe('2026-12-11');
    expect(clock.localDay(at, 'Asia/Tokyo')).toBe('2026-12-12');
    expect(clock.localDay(at, 'Mars/Olympus')).toBe('2026-12-12');
    expect(clock.isTimeZone('Europe/London')).toBe(true);
    expect(clock.isTimeZone('Mars/Olympus')).toBe(false);
  });

  it('gives the local hour in a zone (0-23), and the UTC hour for a zone it cannot use', () => {
    const clock = new SystemClock();
    const at = instant('2026-12-12T13:30:00Z');
    expect(clock.localHour(at, 'America/New_York')).toBe(8);
    expect(clock.localHour(at, 'Asia/Kolkata')).toBe(19);
    expect(clock.localHour(instant('2026-12-12T05:00:00Z'), 'America/New_York')).toBe(0);
    expect(clock.localHour(at, 'Mars/Olympus')).toBe(13);
  });
});

describe('R2CardBank', () => {
  it('reads a book’s bank from its key, and an absent bank is empty', async () => {
    const reads: string[] = [];
    const bucket = {
      get: (key: string) => {
        reads.push(key);
        return Promise.resolve(
          key === 'cards/b.json'
            ? { text: () => Promise.resolve('{"b/c/l":[{"id":"b/c/l#1","front":"F","back":"B"}]}') }
            : null,
        );
      },
    };
    const bank = new R2CardBank(bucket);
    expect(await bank.book('b')).toEqual({ 'b/c/l': [{ id: 'b/c/l#1', front: 'F', back: 'B' }] });
    expect(await bank.book('none')).toEqual({});
    expect(reads).toEqual(['cards/b.json', 'cards/none.json']);
  });
});
