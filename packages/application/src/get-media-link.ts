// Use case: may this listener hear this chapter's audio, and where from? The same rule as
// lessons decides (AccessPolicy: free chapters for everyone, the rest for Pro). The answer
// is a link that expires in minutes, so the player streams from R2 directly (its many range
// requests never touch the Worker) and a shared link stops working soon after.
import { AccessPolicy, type AccessPolicyInterface } from '@arcadia/domain';
import type { ClockInterface } from './interfaces/import-ports.interface';
import type {
  GetMediaLinkInterface,
  MediaAccessResult,
  MediaIndexInterface,
  MediaLinkerInterface,
  MediaLinkRequest,
  MediaLinkResult,
} from './interfaces/media-ports.interface';

export const MEDIA_LINK_SECONDS = 600;

/** Where a lesson's narration lives in the media bucket. */
export const audioKey = (lessonId: string) => `audio/${lessonId}.m4a`;

export class GetMediaLink implements GetMediaLinkInterface {
  constructor(
    private readonly index: MediaIndexInterface,
    private readonly linker: MediaLinkerInterface,
    private readonly clock: ClockInterface,
    private readonly access: AccessPolicyInterface = new AccessPolicy(),
  ) {}

  authorize(request: MediaLinkRequest): MediaAccessResult {
    const entry = this.index.find(request.lessonId);
    if (!entry) return { status: 'not_found' };
    const allowed = this.access.canRead(
      { chapterIndex: entry.chapterIndex, ...(entry.free ? { freeOverride: true } : {}) },
      request.entitlement,
      this.clock.today(),
    );
    return allowed ? { status: 'ok', entry } : { status: 'forbidden' };
  }

  async run(request: MediaLinkRequest): Promise<MediaLinkResult> {
    const decision = this.authorize(request);
    if (decision.status !== 'ok') return { status: decision.status };
    const url = await this.linker.link(decision.entry.key, MEDIA_LINK_SECONDS);
    return { status: 'ok', url, ttlSeconds: MEDIA_LINK_SECONDS };
  }
}
