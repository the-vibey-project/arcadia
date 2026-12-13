import { describe, expect, it } from 'vitest';
import { isoDate } from '@arcadia/domain';
import { GetMediaLink, MEDIA_LINK_SECONDS, audioKey } from '../src/get-media-link';
import type { MediaEntry } from '../src/interfaces/media-ports.interface';

const entry = (chapterIndex: number): MediaEntry => ({
  lessonId: `b/c${String(chapterIndex)}/l`,
  chapterIndex,
  key: audioKey(`b/c${String(chapterIndex)}/l`),
  seconds: 300,
  bytes: 1,
  sha256: 'x',
});
const entries = new Map([
  ['b/c0/l', entry(0)],
  ['b/c5/l', entry(5)],
  ['b/c7/l', { ...entry(7), free: true }],
]);
const links: [string, number][] = [];
const media = new GetMediaLink(
  { find: (lessonId) => entries.get(lessonId) },
  {
    link: (key, ttl) => {
      links.push([key, ttl]);
      return Promise.resolve(`https://r2.example/${key}?sig`);
    },
  },
  { today: () => isoDate('2026-12-10') },
);

describe('GetMediaLink', () => {
  it('links a free chapter for anyone, briefly', async () => {
    expect(await media.run({ lessonId: 'b/c0/l', entitlement: null })).toEqual({
      status: 'ok',
      url: 'https://r2.example/audio/b/c0/l.m4a?sig',
      ttlSeconds: MEDIA_LINK_SECONDS,
    });
    expect(links).toEqual([['audio/b/c0/l.m4a', 600]]);
  });

  it('keeps Pro chapters for Pro, and knows nothing of unpublished ones', async () => {
    const pro = { plan: 'founding_lifetime' as const, activeThrough: null };
    expect(await media.run({ lessonId: 'b/c5/l', entitlement: null })).toEqual({
      status: 'forbidden',
    });
    expect((await media.run({ lessonId: 'b/c5/l', entitlement: pro })).status).toBe('ok');
    expect((await media.run({ lessonId: 'b/c7/l', entitlement: null })).status).toBe('ok');
    expect(await media.run({ lessonId: 'x/c0/l', entitlement: null })).toEqual({
      status: 'not_found',
    });
    expect(media.authorize({ lessonId: 'b/c0/l', entitlement: null })).toEqual({
      status: 'ok',
      entry: entry(0),
    });
  });
});
