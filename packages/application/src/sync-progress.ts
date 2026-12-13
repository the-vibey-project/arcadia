// Use case: keep a signed-in learner's progress in one place. Browsers send claims (a lesson
// finished just now, or everything a guest finished before signing in); the policy decides
// which are worth storing, the store keeps each lesson's first finish, and the answer is the
// whole record so a second device catches up on its next sync.
import {
  ProgressPolicy,
  type Completion,
  type CompletionClaim,
  type ProgressPolicyInterface,
} from '@arcadia/domain';
import type {
  InstantClockInterface,
  ProgressStoreInterface,
  SyncProgressInterface,
} from './interfaces/account-ports.interface';

export class SyncProgress implements SyncProgressInterface {
  constructor(
    private readonly store: ProgressStoreInterface,
    private readonly clock: InstantClockInterface,
    private readonly policy: ProgressPolicyInterface = new ProgressPolicy(),
    /**
     * Whether a lesson exists. Claims for anything else are dropped before they cost a D1
     * write: with the store keeping only first records, an account can then write at most one
     * row per real lesson, ever.
     */
    private readonly exists: (lessonId: string) => boolean = () => true,
  ) {}

  list(userId: string): Promise<Completion[]> {
    return this.store.list(userId);
  }

  /** The account's whole record, and how many lessons were new to it (each earns XP). */
  async record(
    userId: string,
    claims: readonly CompletionClaim[],
  ): Promise<{ record: Completion[]; added: number }> {
    const real = claims.filter((claim) => this.exists(claim.lessonId));
    const accepted = this.policy.accept(real, this.clock.now());
    const added = accepted.length > 0 ? (await this.store.add(userId, accepted)).length : 0;
    return { record: await this.store.list(userId), added };
  }
}
