// Streams a media object straight from an R2 binding, honouring Range requests so a player
// can seek. This is the fallback where no signing keys exist (local development); in
// production the Worker hands out signed links instead and never carries the bytes.
export interface R2RangeObject {
  readonly size: number;
  readonly body: ReadableStream;
  readonly range?: {
    readonly offset?: number;
    readonly length?: number;
    /** `bytes=-N`: the last N bytes. */
    readonly suffix?: number;
  };
  readonly httpEtag: string;
}

/** The slice of Workers' R2Bucket this adapter needs, so tests can pass a double. */
export interface R2BucketLike {
  get(key: string, options?: { range?: Headers }): Promise<R2RangeObject | null>;
}

export class R2BindingMedia {
  constructor(private readonly bucket: R2BucketLike) {}

  async response(key: string, request: Request): Promise<Response> {
    const ranged = request.headers.has('range');
    const object = await this.bucket.get(key, ranged ? { range: request.headers } : undefined);
    if (!object) return new Response(null, { status: 404 });
    const headers = new Headers({
      'content-type': 'audio/mp4',
      'accept-ranges': 'bytes',
      etag: object.httpEtag,
      'cache-control': 'private, max-age=600',
    });
    if (!ranged || !object.range) {
      headers.set('content-length', String(object.size));
      return new Response(object.body, { status: 200, headers });
    }
    const { suffix } = object.range;
    const offset = suffix === undefined ? (object.range.offset ?? 0) : object.size - suffix;
    const length = object.range.length ?? object.size - offset;
    headers.set('content-length', String(length));
    headers.set(
      'content-range',
      `bytes ${String(offset)}-${String(offset + length - 1)}/${String(object.size)}`,
    );
    return new Response(object.body, { status: 206, headers });
  }
}
