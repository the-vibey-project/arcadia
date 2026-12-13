import { describe, expect, it } from 'vitest';
import type { MediaEntry } from '@arcadia/application';
import type { SiteBook } from '../lib/catalog-types';
import { coverSvg, feedTemplate, ORIGIN, TOKEN } from '../scripts/podcast-feed';

const lesson = (chapter: string, slug: string, index: number, title: string) => ({
  id: `bk/${chapter}/${slug}`,
  slug,
  index,
  title,
  minutes: 5,
  free: false,
});
const BOOK = {
  slug: 'bk',
  title: 'Faith & <Code>',
  category: 'general',
  listed: true,
  assignments: [],
  textRights: 'full',
  allFree: false,
  lessonCount: 4,
  minutes: 20,
  chapters: [
    {
      slug: 'one',
      index: 0,
      title: 'Chapter "One"',
      free: true,
      lessons: [lesson('one', 'a', 0, 'First'), lesson('one', 'b', 1, 'Second')],
    },
    {
      slug: 'two',
      index: 1,
      title: 'Two',
      free: false,
      lessons: [lesson('two', 'c', 0, 'Unvoiced'), lesson('two', 'd', 1, 'Fourth')],
    },
  ],
} as unknown as SiteBook;
const entry = (lessonId: string, seconds: number, bytes: number): MediaEntry => ({
  lessonId,
  chapterIndex: 0,
  key: `audio/${lessonId}.m4a`,
  seconds,
  bytes,
  sha256: '0'.repeat(64),
});
// Out of order on purpose: the feed follows the book, not the index file.
const MEDIA = [
  entry('bk/two/d', 61.6, 300),
  entry('bk/one/a', 242.9, 100),
  entry('bk/one/b', 30, 200),
];
const items = (xml: string) => xml.split('<item>').slice(1);

describe('feedTemplate', () => {
  const xml = feedTemplate(BOOK, MEDIA) ?? '';

  it('lists the narrated lessons as episodes in book order, chapters as seasons', () => {
    const list = items(xml);
    expect(list).toHaveLength(3);
    expect(list.map((i) => /<itunes:season>(\d+)</.exec(i)?.[1])).toEqual(['1', '1', '2']);
    expect(list.map((i) => /<itunes:episode>(\d+)</.exec(i)?.[1])).toEqual(['1', '2', '3']);
    expect(list[0]).toContain('<title>Chapter &quot;One&quot; · First</title>');
    expect(list[2]).toContain('<title>Two · Fourth</title>');
  });

  it('points each episode at the Worker, with its size, length and a stable guid', () => {
    const first = items(xml)[0] ?? '';
    expect(first).toContain(
      `<enclosure url="${ORIGIN}/api/podcast/bk/${TOKEN}/one/a.m4a" length="100" type="audio/mp4"/>`,
    );
    expect(first).toContain('<itunes:duration>243</itunes:duration>');
    expect(first).toContain('<guid isPermaLink="false">bk/one/a</guid>');
    expect(items(xml)[2]).toContain('<itunes:duration>62</itunes:duration>');
  });

  it('dates episodes a day apart from 2026-01-01, so date order is lesson order', () => {
    expect(items(xml).map((i) => /<pubDate>([^<]+)</.exec(i)?.[1])).toEqual([
      'Thu, 01 Jan 2026 00:00:00 GMT',
      'Fri, 02 Jan 2026 00:00:00 GMT',
      'Sat, 03 Jan 2026 00:00:00 GMT',
    ]);
  });

  it('is a private serial show with its cover and the course page’s description', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<title>Faith &amp; &lt;Code&gt; · Arcadia</title>');
    expect(xml).toContain('<itunes:type>serial</itunes:type>');
    expect(xml).toContain('<itunes:block>Yes</itunes:block>');
    expect(xml).toContain(`<itunes:image href="${ORIGIN}/podcast/bk.jpg"/>`);
    expect(xml).toContain(
      '<description>A 4-lesson course from Faith &amp; &lt;Code&gt;.</description>',
    );
    expect(xml).toContain(`<link>${ORIGIN}/courses/bk</link>`);
  });

  it('carries no lesson text: an episode’s notes are its chapter and a link', () => {
    expect(items(xml)[0]).toContain(
      `<description>From Chapter &quot;One&quot;. Read it at ${ORIGIN}/courses/bk/one/a</description>`,
    );
  });

  it('makes no feed for a book with no narration', () => {
    expect(feedTemplate(BOOK, [])).toBeNull();
  });
});

describe('coverSvg', () => {
  it('is a 3000-pixel square with the title escaped', () => {
    const svg = coverSvg('A & B');
    expect(svg).toContain('width="3000" height="3000"');
    expect(svg).toContain('A &amp; B');
    expect(svg).not.toContain('A & B');
  });

  it('wraps a long title onto several lines', () => {
    const svg = coverSvg('Orchestrating AI Coding Agents in Practice');
    expect((svg.match(/<tspan /g) ?? []).length).toBeGreaterThan(1);
  });
});
