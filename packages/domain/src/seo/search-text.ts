// The text search engines and AI answer engines read, built from plain inputs: page
// descriptions, robots.txt, sitemap.xml, llms.txt and JSON-LD. Pure: the content build and the
// pages call it with what the catalog holds (docs/superpowers/specs/2026-12-12-seo-leo-design.md).
import type {
  LlmsDoc,
  SearchTextInterface,
  SitemapEntry,
} from './interfaces/search-text.interface';

/**
 * Crawlers that collect text to train models, refused everywhere (default policy, 12 December
 * 2026: block training, allow answers). Answer and search bots (OAI-SearchBot, ChatGPT-User,
 * Claude-SearchBot, Claude-User, PerplexityBot, Googlebot, Bingbot) stay allowed. Names from the
 * operators' own crawler pages and the ai-robots-txt list, checked 12 December 2026.
 */
export const TRAINING_CRAWLERS: readonly string[] = [
  'GPTBot',
  'ClaudeBot',
  'anthropic-ai',
  'Google-Extended',
  'CCBot',
  'Applebot-Extended',
  'Meta-ExternalAgent',
  'meta-externalagent',
  'FacebookBot',
  'Bytespider',
  'Amazonbot',
  'cohere-training-data-crawler',
  'cohere-ai',
  'Diffbot',
  'omgili',
  'Timpibot',
  'AI2Bot',
  'PanguBot',
];

const ELLIPSIS = '…';

/** Links, bold and emphasis removed, outside code spans. */
const unmark = (text: string): string =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|[^\w])[*_]([^*_]+)[*_](?=[^\w]|$)/g, '$1$2');

/**
 * Markdown marks a summary may carry, removed so a description reads as plain text. A code span
 * keeps its text exactly: `__init__` and `*loop` are names, not emphasis.
 */
function plain(text: string): string {
  return text
    .split(/`([^`]+)`/)
    .map((part, i) => (i % 2 === 1 ? part : unmark(part)))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Where one sentence ends: after . ! or ?, and any closing quotes or brackets, before a space. */
const SENTENCE_END = /(?<=[.!?][)\]"'”’]*)\s+/;

const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export class SearchText implements SearchTextInterface {
  readonly #blockTraining: boolean;

  /** blockTraining: refuse TRAINING_CRAWLERS in robots.txt (crawlers.blockTraining). */
  constructor(options: { readonly blockTraining?: boolean } = {}) {
    this.#blockTraining = options.blockTraining ?? true;
  }

  /** Whole sentences up to `max` characters; an ellipsis only when no sentence fits. */
  description(text: string, max = 155): string {
    const clean = plain(text);
    let kept = '';
    for (const sentence of clean.split(SENTENCE_END)) {
      const next = kept ? `${kept} ${sentence}` : sentence;
      if (next.length > max) break;
      kept = next;
    }
    if (kept || clean.length === 0) return kept;
    const cut = clean.slice(0, max - 1);
    const space = cut.lastIndexOf(' ');
    return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}${ELLIPSIS}`;
  }

  robots(origin: string): string {
    const blocked = this.#blockTraining
      ? `${TRAINING_CRAWLERS.map((bot) => `User-agent: ${bot}\nDisallow: /\n`).join('\n')}\n`
      : '';
    return `${blocked}User-agent: *\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
  }

  /** A page's address as the page declares it: vinext writes a root canonical as the bare origin. */
  private pageUrl(origin: string, path: string): string {
    return path === '/' ? origin : origin + path;
  }

  sitemap(origin: string, entries: readonly SitemapEntry[]): string {
    const urls = entries.map(
      (e) =>
        `<url><loc>${escapeXml(this.pageUrl(origin, e.path))}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`,
    );
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls,
      '</urlset>',
      '',
    ].join('\n');
  }

  llms(origin: string, doc: LlmsDoc): string {
    const sections = doc.sections.map((section) => {
      const links = section.links.map(
        (l) => `- [${l.title}](${this.pageUrl(origin, l.path)})${l.note ? `: ${l.note}` : ''}`,
      );
      return `## ${section.title}\n\n${links.join('\n')}\n`;
    });
    return [`# ${doc.title}\n`, `> ${doc.summary}\n`, ...sections].join('\n');
  }

  /** JSON for a `<script type="application/ld+json">`: no `<`, `>` or `&` can end the script. */
  jsonLd(value: unknown): string {
    return JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');
  }
}
