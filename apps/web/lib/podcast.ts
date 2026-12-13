// The Pro podcast feed's request half (docs/superpowers/specs/2026-12-12-podcast-feed-design.md):
// what a feed or episode URL answers, after PodcastAccess's checks. No Worker bindings here, so
// it is tested directly; lib/podcast-wiring.ts connects it to D1, the secret and the templates.
import type { PodcastAccessInterface, PodcastTokensInterface } from '@arcadia/application';
import type { Entitlement } from '@arcadia/domain';
import { ActionTokenSigner } from '@arcadia/platform';

/** Every link is issued as at 2026-01-01, so a member's link is the same until they reset it. */
export const PODCAST_ISSUED_AT = 1_767_225_600;
const TEN_YEARS = 10 * 365 * 24 * 60 * 60;
const ACTION = 'podcast';

export interface PodcastFile {
  readonly contract: 'arcadia.podcast/v1';
  readonly books: readonly {
    readonly slug: string;
    readonly title: string;
    readonly etag: string;
    readonly template: string;
    /** Its narrated lessons' ids: the only episodes its URLs may name. */
    readonly lessons: readonly string[];
  }[];
}

/** Podcast links as ActionTokenSigner tokens: action `podcast`, `{ sub, v }`, ten years. */
export class ActionPodcastTokens implements PodcastTokensInterface {
  readonly #issuer: ActionTokenSigner;
  readonly #verifier: ActionTokenSigner;

  constructor(secret: string, nowSeconds: () => number) {
    this.#issuer = new ActionTokenSigner(secret, () => PODCAST_ISSUED_AT);
    this.#verifier = new ActionTokenSigner(secret, nowSeconds);
  }

  issue(userId: string, version: number): Promise<string> {
    return this.#issuer.issue(ACTION, {
      ttlSeconds: TEN_YEARS,
      payload: { sub: userId, v: version },
    });
  }

  async read(token: string): Promise<{ userId: string; version: number } | null> {
    try {
      const body = await this.#verifier.verify(token, ACTION);
      return typeof body.sub === 'string' && typeof body.v === 'number'
        ? { userId: body.sub, version: body.v }
        : null;
    } catch {
      return null;
    }
  }
}

const empty = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'private, no-store' } });

/** `<slug>.<ext>` → slug, or null when the path does not end in that extension. */
const strip = (segment: string, ext: string) =>
  segment.endsWith(ext) ? segment.slice(0, -ext.length) : null;

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The site's address for a feed's links: always https outside local development, so an app
 * that fetched the feed over http (older podcast:// handling) never sends a token in the clear.
 */
export function feedOrigin(requestUrl: string): string {
  const url = new URL(requestUrl);
  if (!LOCAL.has(url.hostname)) url.protocol = 'https:';
  return url.origin;
}

/**
 * If-None-Match by HTTP's weak comparison (RFC 9110, 13.1.2): it may list several tags or say `*`,
 * and Cloudflare weakens the tag to W/"…" when it compresses the feed, so an app sends that back.
 */
function hasVersion(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === '*') return true;
  const opaque = (tag: string) => tag.trim().replace(/^W\//, '');
  return ifNoneMatch.split(',').some((tag) => opaque(tag) === etag);
}

/** GET /api/podcast/<book>/<token>.xml */
export async function feedResponse(
  book: string,
  rawToken: string,
  origin: string,
  access: PodcastAccessInterface,
  file: PodcastFile,
  ifNoneMatch: string | null,
): Promise<Response> {
  const token = strip(rawToken, '.xml');
  const feed = file.books.find((b) => b.slug === book);
  if (!token || !feed) return empty(404);
  const check = await access.check(token);
  if (check.status !== 'ok') return empty(check.status === 'forbidden' ? 403 : 404);
  const etag = `"${feed.etag}"`;
  const headers = {
    'content-type': 'application/rss+xml; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-robots-tag': 'noindex',
    etag,
  };
  if (hasVersion(ifNoneMatch, etag)) return new Response(null, { status: 304, headers });
  const body = feed.template.replaceAll('@@ORIGIN@@', origin).replaceAll('@@TOKEN@@', token);
  return new Response(body, { status: 200, headers });
}

/** GET /api/podcast/<book>/<token>/<chapter>/<lesson>.m4a: which lesson, if this link may hear it. */
export async function episodeTarget(
  book: string,
  token: string,
  chapter: string,
  rawLesson: string,
  access: PodcastAccessInterface,
  file: PodcastFile,
): Promise<{ status: 'ok'; lessonId: string; entitlement: Entitlement } | { status: 403 | 404 }> {
  const lesson = strip(rawLesson, '.m4a');
  const lessonId = `${book}/${chapter}/${lesson ?? ''}`;
  const feed = file.books.find((b) => b.slug === book);
  if (!lesson || !feed?.lessons.includes(lessonId)) return { status: 404 };
  const check = await access.check(token);
  if (check.status !== 'ok') return { status: check.status === 'forbidden' ? 403 : 404 };
  return { status: 'ok', lessonId, entitlement: check.entitlement };
}

/** What /account shows: each course's feed URL for a Pro member, none for anyone else. */
export async function podcastLinks(
  userId: string,
  origin: string,
  access: PodcastAccessInterface,
  file: PodcastFile,
): Promise<{ pro: boolean; feeds: { book: string; title: string; url: string }[] }> {
  const { pro, token } = await access.link(userId);
  if (!pro || !token) return { pro: false, feeds: [] };
  return {
    pro: true,
    feeds: file.books.map((b) => ({
      book: b.slug,
      title: b.title,
      url: `${origin}/api/podcast/${b.slug}/${token}.xml`,
    })),
  };
}
