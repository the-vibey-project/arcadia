// A lesson's narration, once access is decided: a redirect to a link that expires in ten minutes
// where R2 signing keys exist (the player's range requests then go to R2, never the Worker), or
// the object streamed from the binding without them (local development), ranges included. The
// lesson player's route and the podcast episode route both answer this way.
import { env } from 'cloudflare:workers';
import { GetMediaLink, type MediaLinkRequest } from '@arcadia/application';
import { R2BindingMedia, R2Presigner, SystemClock } from '@arcadia/infrastructure/edge';
import { mediaIndex } from './media';
import { privateBucket } from './private-files';

interface SigningKeys {
  readonly R2_ACCOUNT_ID?: string;
  readonly R2_ACCESS_KEY_ID?: string;
  readonly R2_SECRET_ACCESS_KEY?: string;
}

function presigner(): R2Presigner | undefined {
  // Optional secrets: absent in local development, so not part of the generated Env type.
  const keys = env as unknown as SigningKeys;
  if (!keys.R2_ACCOUNT_ID || !keys.R2_ACCESS_KEY_ID || !keys.R2_SECRET_ACCESS_KEY) return undefined;
  return new R2Presigner({
    accountId: keys.R2_ACCOUNT_ID,
    accessKeyId: keys.R2_ACCESS_KEY_ID,
    secretAccessKey: keys.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET,
  });
}

/** Where no signing keys exist the answer streams instead, so nothing ever asks for a link. */
const NO_LINKER = { link: () => Promise.reject(new Error('no R2 signing keys configured')) };

export const emptyResponse = (status: number) =>
  new Response(null, { status, headers: { 'cache-control': 'no-store' } });

/** The media use case for this request: free chapters need no entitlement, the rest Pro. */
export function mediaLinks(): { media: GetMediaLink; signed: boolean } {
  const linker = presigner();
  return {
    media: new GetMediaLink(mediaIndex, linker ?? NO_LINKER, new SystemClock()),
    signed: !!linker,
  };
}

/** Answers `ask` with a redirect to R2, or the streamed object, or 403/404. */
export async function mediaAnswer(request: Request, ask: MediaLinkRequest): Promise<Response> {
  const { media, signed } = mediaLinks();
  if (signed) {
    const link = await media.run(ask);
    if (link.status === 'not_found') return emptyResponse(404);
    if (link.status === 'forbidden') return emptyResponse(403);
    return new Response(null, {
      status: 302,
      headers: { location: link.url, 'cache-control': 'private, no-store' },
    });
  }
  const decision = media.authorize(ask);
  if (decision.status !== 'ok') return emptyResponse(decision.status === 'forbidden' ? 403 : 404);
  // Audio is an R2 feature: a site that keeps its private files in the Worker has none.
  const bucket = privateBucket();
  if (bucket === undefined) return emptyResponse(404);
  return new R2BindingMedia(bucket).response(decision.entry.key, request);
}
