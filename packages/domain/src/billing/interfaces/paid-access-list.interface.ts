/** One sign-in linked to a learner: the provider and that provider's own account id. */
export interface LinkedAccount {
  readonly providerId: string;
  readonly accountId: string;
}

/** What a paid-access check knows about a signed-in learner. */
export interface AccountIdentity {
  readonly email: string;
  readonly emailVerified: boolean;
  readonly accounts: readonly LinkedAccount[];
}

export interface PaidAccessListInterface {
  /** False when everyone may pay and open paid content (production). */
  readonly restricted: boolean;
  /** Whether this learner may pay and open paid content. A guest (null) is admitted only when open. */
  admits(identity: AccountIdentity | null): boolean;
}
