// The Pro podcast feed's build-time half (docs/superpowers/specs/2026-12-12-podcast-feed-design.md):
// one RSS template per narrated course, and its cover. A template holds TOKEN and ORIGIN where
// the member's token and the site's address go; the Worker fills them in after its checks, so
// a feed costs no XML building per request. Episode notes carry titles only, never lesson text.
import type { MediaEntry } from '@arcadia/application';
import type { SiteBook } from '../lib/catalog-types';
import { SITE } from '../lib/site';

export const TOKEN = '@@TOKEN@@';
export const ORIGIN = '@@ORIGIN@@';
/** Episode n is dated n-1 days after this, so date order is lesson order in every app. */
const FIRST_EPISODE = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;
/** The feed's author line: `owner.name` in arcadia.config.ts. */
const AUTHOR = SITE.owner.name;

export const esc = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** The course's feed template, or null when none of its lessons is narrated. */
export function feedTemplate(book: SiteBook, media: readonly MediaEntry[]): string | null {
  const audio = new Map(media.map((m) => [m.lessonId, m]));
  const episodes = book.chapters.flatMap((chapter) =>
    chapter.lessons.flatMap((lesson) => {
      const clip = audio.get(lesson.id);
      return clip ? [{ chapter, lesson, clip }] : [];
    }),
  );
  if (episodes.length === 0) return null;
  const course = `${ORIGIN}/courses/${book.slug}`;
  const items = episodes.map(({ chapter, lesson, clip }, i) =>
    [
      '<item>',
      `<title>${esc(`${chapter.title} · ${lesson.title}`)}</title>`,
      `<description>${esc(`From ${chapter.title}. Read it at `)}${course}/${chapter.slug}/${lesson.slug}</description>`,
      `<enclosure url="${ORIGIN}/api/podcast/${book.slug}/${TOKEN}/${chapter.slug}/${lesson.slug}.m4a" length="${String(clip.bytes)}" type="audio/mp4"/>`,
      `<guid isPermaLink="false">${esc(lesson.id)}</guid>`,
      `<pubDate>${new Date(FIRST_EPISODE + i * DAY_MS).toUTCString()}</pubDate>`,
      `<itunes:duration>${String(Math.round(clip.seconds))}</itunes:duration>`,
      `<itunes:season>${String(chapter.index + 1)}</itunes:season>`,
      `<itunes:episode>${String(i + 1)}</itunes:episode>`,
      '<itunes:episodeType>full</itunes:episodeType>',
      '</item>',
    ].join(''),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">',
    '<channel>',
    `<title>${esc(`${book.title} · Arcadia`)}</title>`,
    `<link>${course}</link>`,
    `<description>${esc(`A ${String(book.lessonCount)}-lesson course from ${book.title}.`)}</description>`,
    '<language>en</language>',
    `<itunes:author>${esc(AUTHOR)}</itunes:author>`,
    `<itunes:image href="${ORIGIN}/podcast/${book.slug}.jpg"/>`,
    '<itunes:type>serial</itunes:type>',
    '<itunes:explicit>false</itunes:explicit>',
    '<itunes:block>Yes</itunes:block>',
    '<podcast:locked>yes</podcast:locked>',
    ...items,
    '</channel>',
    '</rss>',
  ].join('\n');
}

/** Breaks a title into lines of at most `width` characters, at spaces. */
export const wrap = (title: string, width: number) =>
  title.split(' ').reduce<string[]>((lines, word) => {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else lines.push(word);
    return lines;
  }, []);

/** The course's cover: 3000 px square, the site's dark ground, gradient and serif title. */
export function coverSvg(title: string): string {
  const lines = wrap(title, 14);
  const size = lines.length > 3 ? 230 : 280;
  const top = 1500 - ((lines.length - 1) * size * 1.1) / 2;
  const tspans = lines
    .map(
      (line, i) =>
        `<tspan x="240" y="${String(Math.round(top + i * size * 1.1))}">${esc(line)}</tspan>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="3000" viewBox="0 0 3000 3000">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="0.3"><stop offset="0" stop-color="#f5b552"/><stop offset="0.45" stop-color="#ff7a9c"/><stop offset="1" stop-color="#b3a1ff"/></linearGradient>
<radialGradient id="v" cx="0.85" cy="0.05" r="0.7"><stop offset="0" stop-color="#b3a1ff" stop-opacity="0.35"/><stop offset="1" stop-color="#b3a1ff" stop-opacity="0"/></radialGradient>
<radialGradient id="a" cx="0.05" cy="0.95" r="0.6"><stop offset="0" stop-color="#f5b552" stop-opacity="0.22"/><stop offset="1" stop-color="#f5b552" stop-opacity="0"/></radialGradient>
</defs>
<rect width="3000" height="3000" fill="#0a0b14"/>
<rect width="3000" height="3000" fill="url(#v)"/>
<rect width="3000" height="3000" fill="url(#a)"/>
<rect x="240" y="300" width="560" height="24" rx="12" fill="url(#g)"/>
<text font-family="Fraunces, Georgia, 'Times New Roman', serif" font-weight="600" font-size="${String(size)}" fill="#eef0ff">${tspans}</text>
<text x="240" y="2700" font-family="Fraunces, Georgia, 'Times New Roman', serif" font-size="150" font-weight="600"><tspan fill="#eef0ff">arc</tspan><tspan fill="#f5b552">adia</tspan></text>
</svg>`;
}
