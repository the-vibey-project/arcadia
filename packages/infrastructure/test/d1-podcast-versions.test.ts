import { describe, expect, it } from 'vitest';
import { D1PodcastVersions } from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

describe('D1PodcastVersions', () => {
  it('starts every learner at version 0, with or without a learner row', async () => {
    const d1 = new SqliteD1();
    const versions = new D1PodcastVersions(d1);
    expect(await versions.version('u1')).toBe(0);
    d1.db.exec(`insert into learner (userId, timeZone) values ('u1', 'Asia/Tokyo')`);
    expect(await versions.version('u1')).toBe(0);
  });

  it('creates a missing row in UTC on the first reset, and counts up after', async () => {
    const d1 = new SqliteD1();
    const versions = new D1PodcastVersions(d1);
    await versions.bump('u1');
    expect(await versions.version('u1')).toBe(1);
    expect(d1.db.prepare(`select timeZone from learner where userId = 'u1'`).get()).toEqual({
      timeZone: 'UTC',
    });
    d1.db.exec(`update learner set timeZone = 'Asia/Tokyo' where userId = 'u1'`);
    await versions.bump('u1');
    expect(await versions.version('u1')).toBe(2);
    expect(d1.db.prepare(`select timeZone from learner where userId = 'u1'`).get()).toEqual({
      timeZone: 'Asia/Tokyo',
    });
  });
});
