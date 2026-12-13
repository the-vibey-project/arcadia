import { describe, expect, it } from 'vitest';
import { PaidAccessList, type AccountIdentity, type Entitlement } from '@arcadia/domain';
import { AdmittedBillingStore, PaidAccessGate } from '../src';
import type { AccountIdentityReaderInterface, BillingStoreInterface } from '../src';

const PRO: Entitlement = { plan: 'pro_annual', activeThrough: null };

class Identities implements AccountIdentityReaderInterface {
  reads: string[] = [];
  constructor(private readonly known: Record<string, AccountIdentity>) {}
  identity(userId: string): Promise<AccountIdentity | null> {
    this.reads.push(userId);
    return Promise.resolve(this.known[userId] ?? null);
  }
}

const identities = () =>
  new Identities({
    owner: { email: 'me@example.com', emailVerified: true, accounts: [] },
    other: { email: 'other@example.com', emailVerified: true, accounts: [] },
  });

describe('PaidAccessGate', () => {
  it('admits everyone without reading anything when the list is open', async () => {
    const reader = identities();
    const gate = new PaidAccessGate(PaidAccessList.open(), reader);
    expect(await gate.admits('other')).toBe(true);
    expect(await gate.admits(null)).toBe(true);
    expect(reader.reads).toEqual([]);
  });

  it('admits only listed learners where restricted', async () => {
    const gate = new PaidAccessGate(PaidAccessList.parse('email:me@example.com'), identities());
    expect(await gate.admits('owner')).toBe(true);
    expect(await gate.admits('other')).toBe(false);
    expect(await gate.admits('deleted')).toBe(false);
    expect(await gate.admits(null)).toBe(false);
  });
});

describe('AdmittedBillingStore', () => {
  it('hides the entitlement of a learner the gate refuses, and passes the rest through', async () => {
    const calls: string[] = [];
    const inner = new Proxy({} as BillingStoreInterface, {
      get:
        (_, name: string) =>
        (...args: unknown[]) => {
          calls.push(`${name}(${args.join(',')})`);
          return Promise.resolve(name === 'entitlement' ? PRO : null);
        },
    });
    const store = new AdmittedBillingStore(
      inner,
      new PaidAccessGate(PaidAccessList.parse('email:me@example.com'), identities()),
    );
    expect(await store.entitlement('owner')).toEqual(PRO);
    expect(await store.entitlement('other')).toBeNull();
    await store.customerOf('u');
    await store.userOf('c');
    await store.linkCustomer('u', 'c', 'at' as never);
    await store.setEntitlement('u', PRO, 'at' as never);
    await store.hasLifetime('u');
    await store.grantLifetime('u', 'p', 'at' as never);
    await store.revokeLifetime('p', 'at' as never);
    await store.lifetimeSold();
    await store.seen('e');
    await store.remember('e', 't', 'at' as never);
    expect(calls).toEqual([
      'entitlement(owner)',
      'customerOf(u)',
      'userOf(c)',
      'linkCustomer(u,c,at)',
      'setEntitlement(u,[object Object],at)',
      'hasLifetime(u)',
      'grantLifetime(u,p,at)',
      'revokeLifetime(p,at)',
      'lifetimeSold()',
      'seen(e)',
      'remember(e,t,at)',
    ]);
  });
});
