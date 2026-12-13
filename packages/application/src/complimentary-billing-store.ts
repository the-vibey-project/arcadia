// Pro without paying, for the accounts named in COMP_PRO_ACCOUNTS (production: the site
// owner's own Google, email-link and GitHub sign-ins). Like AdmittedBillingStore it changes
// only the one read every paid check goes through; nothing is stored and Stripe never hears of
// it, so removing an entry from the list takes the access away at once. Checkout then answers
// "already" (BillingPolicy refuses to sell to a lifetime plan), so a listed account is never
// charged.
import type { Entitlement, Instant, PaidAccessListInterface } from '@arcadia/domain';
import type {
  AccountIdentityReaderInterface,
  BillingStoreInterface,
} from './interfaces/billing-ports.interface';

export const COMPLIMENTARY: Entitlement = {
  plan: 'founding_lifetime',
  activeThrough: null,
  complimentary: true,
};

export class ComplimentaryBillingStore implements BillingStoreInterface {
  constructor(
    private readonly inner: BillingStoreInterface,
    private readonly list: PaidAccessListInterface,
    private readonly identities: AccountIdentityReaderInterface,
  ) {}

  async entitlement(userId: string): Promise<Entitlement | null> {
    // An open list admits everyone: that must never mean everyone gets Pro.
    if (this.list.restricted && this.list.admits(await this.identities.identity(userId))) {
      return COMPLIMENTARY;
    }
    return this.inner.entitlement(userId);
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
