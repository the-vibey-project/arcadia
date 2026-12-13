// Where paid access is restricted (the preview site), only listed learners may pay or open
// paid content. The gate answers "may this learner?"; AdmittedBillingStore applies it to the
// one read every paid-content check goes through, so a refused learner simply has no
// entitlement. Writes and the webhook's own reads are untouched.
import type {
  AccountIdentity,
  Entitlement,
  Instant,
  PaidAccessListInterface,
} from '@arcadia/domain';
import type {
  AccountIdentityReaderInterface,
  BillingStoreInterface,
} from './interfaces/billing-ports.interface';

export class PaidAccessGate {
  constructor(
    private readonly list: PaidAccessListInterface,
    private readonly identities: AccountIdentityReaderInterface,
  ) {}

  /** Reads nothing when the list is open; a guest (null) is refused where it is not. */
  async admits(userId: string | null): Promise<boolean> {
    if (!this.list.restricted) return true;
    const identity: AccountIdentity | null =
      userId === null ? null : await this.identities.identity(userId);
    return this.list.admits(identity);
  }
}

export class AdmittedBillingStore implements BillingStoreInterface {
  constructor(
    private readonly inner: BillingStoreInterface,
    private readonly gate: PaidAccessGate,
  ) {}

  async entitlement(userId: string): Promise<Entitlement | null> {
    return (await this.gate.admits(userId)) ? this.inner.entitlement(userId) : null;
  }

  customerOf(userId: string) {
    return this.inner.customerOf(userId);
  }
  userOf(customerId: string) {
    return this.inner.userOf(customerId);
  }
  linkCustomer(userId: string, customerId: string, at: Instant) {
    return this.inner.linkCustomer(userId, customerId, at);
  }
  setEntitlement(userId: string, entitlement: Entitlement, at: Instant) {
    return this.inner.setEntitlement(userId, entitlement, at);
  }
  hasLifetime(userId: string) {
    return this.inner.hasLifetime(userId);
  }
  grantLifetime(userId: string, paymentId: string, at: Instant) {
    return this.inner.grantLifetime(userId, paymentId, at);
  }
  revokeLifetime(paymentId: string, at: Instant) {
    return this.inner.revokeLifetime(paymentId, at);
  }
  lifetimeSold() {
    return this.inner.lifetimeSold();
  }
  seen(eventId: string) {
    return this.inner.seen(eventId);
  }
  remember(eventId: string, type: string, at: Instant) {
    return this.inner.remember(eventId, type, at);
  }
}
