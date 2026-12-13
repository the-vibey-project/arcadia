// Use case: may this podcast link fetch a feed or an episode right now? A link is a signed
// token naming the member and their link version. It works only while that version is still
// theirs (a reset moves it on) and while they are Pro, so cancelling Pro or resetting stops
// every app at its next fetch. The token never expires on its own: these checks revoke it.
import { AccessPolicy, type AccessPolicyInterface, type IsoDate } from '@arcadia/domain';
import type {
  PodcastAccessInterface,
  PodcastCheck,
  PodcastEntitlementsInterface,
  PodcastTokensInterface,
  PodcastVersionsInterface,
} from './interfaces/podcast-ports.interface';

export class PodcastAccess implements PodcastAccessInterface {
  constructor(
    private readonly tokens: PodcastTokensInterface,
    private readonly versions: PodcastVersionsInterface,
    private readonly entitlements: PodcastEntitlementsInterface,
    private readonly clock: { today(): IsoDate },
    private readonly policy: AccessPolicyInterface = new AccessPolicy(),
  ) {}

  async check(token: string): Promise<PodcastCheck> {
    const claim = await this.tokens.read(token);
    if (!claim) return { status: 'not_found' };
    const [version, entitlement] = await Promise.all([
      this.versions.version(claim.userId),
      this.entitlements.entitlement(claim.userId),
    ]);
    if (version !== claim.version || !entitlement) return { status: 'forbidden' };
    if (!this.policy.hasPro(entitlement, this.clock.today())) return { status: 'forbidden' };
    return { status: 'ok', userId: claim.userId, entitlement };
  }

  async link(userId: string): Promise<{ pro: boolean; token: string | null }> {
    const [version, entitlement] = await Promise.all([
      this.versions.version(userId),
      this.entitlements.entitlement(userId),
    ]);
    if (!this.policy.hasPro(entitlement, this.clock.today())) return { pro: false, token: null };
    return { pro: true, token: await this.tokens.issue(userId, version) };
  }

  reset(userId: string): Promise<void> {
    return this.versions.bump(userId);
  }
}
