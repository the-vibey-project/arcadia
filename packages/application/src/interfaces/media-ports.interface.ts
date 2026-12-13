import type { Entitlement } from '@arcadia/domain';

/** One published media file, as listed in content/generated/<book>/media.json. */
export interface MediaEntry {
  /** `book/chapter/lesson`: narration is published per lesson. */
  readonly lessonId: string;
  /** Chapter index, for the access decision. */
  readonly chapterIndex: number;
  /** True when the book frees this chapter whatever its index (`access: all` in book.yaml). */
  readonly free?: boolean;
  /** Object key in the media bucket. */
  readonly key: string;
  readonly seconds: number;
  readonly bytes: number;
  readonly sha256: string;
}

export interface MediaIndexInterface {
  find(lessonId: string): MediaEntry | undefined;
}

/** Issues a short-lived URL the browser can fetch the object from directly. */
export interface MediaLinkerInterface {
  link(key: string, ttlSeconds: number): Promise<string>;
}

export interface MediaLinkRequest {
  readonly lessonId: string;
  readonly entitlement: Entitlement | null;
}

export type MediaLinkResult =
  | { readonly status: 'ok'; readonly url: string; readonly ttlSeconds: number }
  | { readonly status: 'not_found' }
  | { readonly status: 'forbidden' };

export type MediaAccessResult =
  | { readonly status: 'ok'; readonly entry: MediaEntry }
  | { readonly status: 'not_found' | 'forbidden' };

export interface GetMediaLinkInterface {
  /** Who may hear it; no URL yet. For adapters that stream rather than redirect. */
  authorize(request: MediaLinkRequest): MediaAccessResult;
  run(request: MediaLinkRequest): Promise<MediaLinkResult>;
}
