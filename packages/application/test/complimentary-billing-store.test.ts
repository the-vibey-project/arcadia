import { describe, expect, it } from 'vitest';
import {
  BillingPolicy,
  instant,
  isoDate,
  PaidAccessList,
  type AccountIdentity,
  type Entitlement,
} from '@arcadia/domain';
import { ComplimentaryBillingStore, StartCheckout } from '../src';
import type {
  AccountIdentityReaderInterface,
  BillingStoreInterface,
  PaymentGatewayInterface,
} from '../src';

const MONTHLY: Entitlement = { plan: 'pro_monthly', activeThrough: isoDate('2027-01-12') };
const COMP: Entitlement = { plan: 'lifetime', activeThrough: null, complimentary: true };
const LIST = 'google:me@example.com,email:me@example.com,github:42';

const identities = (known: Record<string, AccountIdentity>): AccountIdentityReaderInterface => ({
  identity: (userId) => Promise.resolve(known[userId] ?? null),
});
const KNOWN = identities({
  google: {
    email: 'Me@Example.com',
    emailVerified: true,
    accounts: [{ providerId: 'google', accountId: 'g-1' }],
  },
  link: { email: 'me@example.com', emailVerified: true, accounts: [] },
  github: {
    email: 'someone@else.com',
    emailVerified: false,
    accounts: [{ providerId: 'github', accountId: '42' }],
  },
  unverified: { email: 'me@example.com', emailVerified: false, accounts: [] },
  stranger: { email: 'other@example.com', emailVerified: true, accounts: [] },
});

/** Records every call; answers MONTHLY for "stranger", null otherwise. */
function innerStore(calls: string[] = []): BillingStoreInterface {
  return new Proxy({} as BillingStoreInterface, {
    get:
      (_, name: string) =>
      (...args: unknown[]) => {
        calls.push(`${name}(${args.join(',')})`);
        if (name === 'entitlement') return Promise.resolve(args[0] === 'stranger' ? MONTHLY : null);
        if (name === 'lifetimeSold') return Promise.resolve(0);
        return Promise.resolve(null);
      },
  });
}

const comp = (list: PaidAccessList, calls: string[] = []) =>
  new ComplimentaryBillingStore(innerStore(calls), list, KNOWN);

describe('ComplimentaryBillingStore', () => {
  it('gives a listed Google, email-link or GitHub identity lifetime Pro with no Stripe row', async () => {
    const store = comp(PaidAccessList.parse(LIST));
    expect(await store.entitlement('google')).toEqual(COMP);
    expect(await store.entitlement('link')).toEqual(COMP);
    expect(await store.entitlement('github')).toEqual(COMP);
  });

  it('answers as the inner store for everyone else', async () => {
    const store = comp(PaidAccessList.parse(LIST));
    expect(await store.entitlement('stranger')).toEqual(MONTHLY);
    expect(await store.entitlement('deleted')).toBeNull();
  });

  it('never trusts an unverified email that matches the list', async () => {
    expect(await comp(PaidAccessList.parse(LIST)).entitlement('unverified')).toBeNull();
  });

  it('changes nothing with an empty list, and never treats an open list as everyone', async () => {
    for (const list of [PaidAccessList.parse(''), PaidAccessList.open()]) {
      const store = comp(list);
      expect(await store.entitlement('google')).toBeNull();
      expect(await store.entitlement('stranger')).toEqual(MONTHLY);
    }
  });

  it('passes every other call to the inner store', async () => {
    const calls: string[] = [];
    const store = comp(PaidAccessList.parse(LIST), calls);
    const at = instant('2026-12-12T08:00:00.000Z');
    await store.customerOf('u');
    await store.userOf('cus_1');
    await store.linkCustomer('u', 'cus_1', at);
    await store.setEntitlement('u', MONTHLY, at);
    await store.hasLifetime('u');
    await store.grantLifetime('u', 'pi_1', at);
    await store.revokeLifetime('pi_1', at);
    await store.lifetimeSold();
    await store.seen('evt_1');
    await store.remember('evt_1', 'invoice.paid', at);
    expect(calls).toEqual([
      'customerOf(u)',
      'userOf(cus_1)',
      `linkCustomer(u,cus_1,${at})`,
      'setEntitlement(u,[object Object],' + at + ')',
      'hasLifetime(u)',
      `grantLifetime(u,pi_1,${at})`,
      `revokeLifetime(pi_1,${at})`,
      'lifetimeSold()',
      'seen(evt_1)',
      'remember(evt_1,invoice.paid,' + at + ')',
    ]);
  });

  it('makes checkout say "already" instead of charging a complimentary account', async () => {
    const gatewayCalls: string[] = [];
    const gateway = new Proxy({} as PaymentGatewayInterface, {
      get: (_, name: string) => () => {
        gatewayCalls.push(name);
        return Promise.resolve(null);
      },
    });
    const clock = {
      today: () => isoDate('2026-12-12'),
      now: () => instant('2026-12-12T08:00:00.000Z'),
    };
    const checkout = new StartCheckout(
      comp(PaidAccessList.parse(LIST)),
      gateway,
      clock,
      new BillingPolicy(),
    );
    const user = { id: 'google', email: 'me@example.com', name: 'Me' };
    expect(await checkout.run({ user, plan: 'pro_monthly', origin: 'https://x' })).toEqual({
      status: 'already',
    });
    expect(gatewayCalls).toEqual([]);
  });
});
