import { describe, expect, it } from 'vitest';
import {
  BillingPolicy,
  instant,
  isoDate,
  resolveSiteConfig,
  type Entitlement,
  type Instant,
} from '@arcadia/domain';
import {
  DescribeAccountPlan,
  HandleBillingEvent,
  OpenBillingPortal,
  ReadPremiumLesson,
  StartCheckout,
  type BillingEvent,
  type BillingStoreInterface,
  type BillingUser,
  type CheckoutRequest,
  type GatewaySubscription,
  type PaymentGatewayInterface,
} from '../src';

const NOW = instant('2026-12-10T12:00:00.000Z');
const clock = { today: () => isoDate('2026-12-10'), now: () => NOW };
const user: BillingUser = { id: 'u1', email: 'learner@example.test', name: 'Learner' };

class MemoryStore implements BillingStoreInterface {
  customers = new Map<string, string>();
  entitlements = new Map<string, Entitlement>();
  lifetimes = new Map<string, { userId: string; refunded: boolean }>();
  events = new Map<string, string>();
  sold = 0;

  customerOf(userId: string) {
    return Promise.resolve(this.customers.get(userId) ?? null);
  }
  userOf(customerId: string) {
    const found = [...this.customers].find(([, c]) => c === customerId);
    return Promise.resolve(found ? found[0] : null);
  }
  linkCustomer(userId: string, customerId: string, at: Instant) {
    expect(at).toBe(NOW);
    if (!this.customers.has(userId)) this.customers.set(userId, customerId);
    return Promise.resolve();
  }
  entitlement(userId: string) {
    return Promise.resolve(this.entitlements.get(userId) ?? null);
  }
  setEntitlement(userId: string, entitlement: Entitlement) {
    this.entitlements.set(userId, entitlement);
    return Promise.resolve();
  }
  hasLifetime(userId: string) {
    return Promise.resolve(
      [...this.lifetimes.values()].some((l) => l.userId === userId && !l.refunded),
    );
  }
  grantLifetime(userId: string, paymentId: string) {
    if (!this.lifetimes.has(paymentId)) this.lifetimes.set(paymentId, { userId, refunded: false });
    return Promise.resolve();
  }
  revokeLifetime(paymentId: string) {
    const pass = this.lifetimes.get(paymentId);
    if (pass) pass.refunded = true;
    return Promise.resolve();
  }
  lifetimeSold() {
    return Promise.resolve(this.sold);
  }
  seen(eventId: string) {
    return Promise.resolve(this.events.has(eventId));
  }
  remember(eventId: string, type: string) {
    this.events.set(eventId, type);
    return Promise.resolve();
  }
}

class FakeGateway implements PaymentGatewayInterface {
  subs: GatewaySubscription[] = [];
  checkouts: CheckoutRequest[] = [];
  ended: string[] = [];
  created = 0;

  createCustomer(u: BillingUser) {
    this.created += 1;
    return Promise.resolve(`cus_${u.id}_${String(this.created)}`);
  }
  checkoutUrl(request: CheckoutRequest) {
    this.checkouts.push(request);
    return Promise.resolve(`https://checkout.stripe.test/${request.offer.plan}`);
  }
  portalUrl(customerId: string, returnUrl: string) {
    return Promise.resolve(`https://billing.stripe.test/${customerId}?return=${returnUrl}`);
  }
  subscriptions() {
    return Promise.resolve(this.subs);
  }
  endAtPeriodEnd(id: string) {
    this.ended.push(id);
    return Promise.resolve();
  }
}

const sub = (over: Partial<GatewaySubscription>): GatewaySubscription => ({
  id: 'sub_1',
  plan: 'pro_monthly',
  status: 'active',
  periodStart: isoDate('2026-12-01'),
  periodEnd: isoDate('2027-01-01'),
  cancelAtPeriodEnd: false,
  ...over,
});

const origin = 'https://learn.example.test';

/** The default plans (monthly and yearly on sale, the lifetime plan off). */
const defaults = new BillingPolicy();
/** Every plan on sale, the lifetime one limited to 100 seats. */
const lifetimeOpen = new BillingPolicy({
  billing: resolveSiteConfig({ billing: { lifetime: { enabled: true } } }).billing,
});

describe('StartCheckout', () => {
  it('refuses a plan nobody sells', async () => {
    const result = await new StartCheckout(
      new MemoryStore(),
      new FakeGateway(),
      clock,
      defaults,
    ).run({
      user,
      plan: 'platinum',
      origin,
    });
    expect(result).toEqual({ status: 'unknown_plan' });
  });

  it('creates the customer once and opens Checkout with the trial for a first subscription', async () => {
    const store = new MemoryStore();
    const gateway = new FakeGateway();
    const checkout = new StartCheckout(store, gateway, clock, defaults);
    const result = await checkout.run({ user, plan: 'pro_monthly', origin });
    expect(result).toEqual({ status: 'redirect', url: 'https://checkout.stripe.test/pro_monthly' });
    expect(store.customers.get('u1')).toBe('cus_u1_1');
    expect(gateway.checkouts[0]).toMatchObject({
      customerId: 'cus_u1_1',
      userId: 'u1',
      trialDays: 7,
      successUrl: `${origin}/account?checkout=success`,
      cancelUrl: `${origin}/pricing?checkout=cancelled`,
    });
    await checkout.run({ user, plan: 'pro_annual', origin });
    expect(gateway.created).toBe(1);
  });

  it('gives no second trial to someone who has subscribed before', async () => {
    const gateway = new FakeGateway();
    gateway.subs = [sub({ status: 'canceled' })];
    await new StartCheckout(new MemoryStore(), gateway, clock, defaults).run({
      user,
      plan: 'pro_annual',
      origin,
    });
    expect(gateway.checkouts[0]?.trialDays).toBe(0);
  });

  it('refuses the lifetime plan while it is off sale', async () => {
    const gateway = new FakeGateway();
    const result = await new StartCheckout(new MemoryStore(), gateway, clock, defaults).run({
      user,
      plan: 'lifetime',
      origin,
    });
    expect(result).toEqual({ status: 'unknown_plan' });
    expect(gateway.checkouts).toEqual([]);
  });

  it('sells the lifetime plan as a one-time payment with no trial', async () => {
    const gateway = new FakeGateway();
    gateway.subs = [sub({})];
    await new StartCheckout(new MemoryStore(), gateway, clock, lifetimeOpen).run({
      user,
      plan: 'lifetime',
      origin,
    });
    expect(gateway.checkouts[0]).toMatchObject({ trialDays: 0 });
    expect(gateway.checkouts[0]?.offer.mode).toBe('payment');
  });

  it('sends a current subscriber away and stops at the lifetime seat limit', async () => {
    const store = new MemoryStore();
    store.entitlements.set('u1', { plan: 'pro_monthly', activeThrough: isoDate('2027-01-01') });
    const checkout = new StartCheckout(store, new FakeGateway(), clock, lifetimeOpen);
    expect(await checkout.run({ user, plan: 'pro_annual', origin })).toEqual({ status: 'already' });
    store.sold = 100;
    expect(await checkout.run({ user, plan: 'lifetime', origin })).toEqual({
      status: 'sold_out',
    });
  });

  it('refuses a plan the site has taken off sale', async () => {
    const yearlyOnly = new BillingPolicy({
      billing: resolveSiteConfig({ billing: { monthly: { enabled: false } } }).billing,
    });
    const gateway = new FakeGateway();
    const checkout = new StartCheckout(new MemoryStore(), gateway, clock, yearlyOnly);
    expect(await checkout.run({ user, plan: 'pro_monthly', origin })).toEqual({
      status: 'unknown_plan',
    });
    expect(await checkout.run({ user, plan: 'pro_annual', origin })).toMatchObject({
      status: 'redirect',
    });
    expect(gateway.checkouts.map((c) => c.offer.plan)).toEqual(['pro_annual']);
  });

  it('never sells out a lifetime plan without a seat limit', async () => {
    const unlimited = new BillingPolicy({
      billing: resolveSiteConfig({ billing: { lifetime: { enabled: true, seats: null } } }).billing,
    });
    const store = new MemoryStore();
    store.sold = 5000;
    const result = await new StartCheckout(store, new FakeGateway(), clock, unlimited).run({
      user,
      plan: 'lifetime',
      origin,
    });
    expect(result).toMatchObject({ status: 'redirect' });
  });

  it('uses the customer that won a race between two tabs', async () => {
    const store = new MemoryStore();
    const original = store.linkCustomer.bind(store);
    store.linkCustomer = async (userId, _customerId, at) => {
      await original(userId, 'cus_other_tab', at);
    };
    const gateway = new FakeGateway();
    await new StartCheckout(store, gateway, clock, defaults).run({
      user,
      plan: 'pro_monthly',
      origin,
    });
    expect(gateway.checkouts[0]?.customerId).toBe('cus_other_tab');
  });

  it('falls back to the new customer if the link cannot be read back', async () => {
    const store = new MemoryStore();
    store.linkCustomer = () => Promise.resolve();
    const gateway = new FakeGateway();
    await new StartCheckout(store, gateway, clock, defaults).run({
      user,
      plan: 'pro_monthly',
      origin,
    });
    expect(gateway.checkouts[0]?.customerId).toBe('cus_u1_1');
  });
});

describe('OpenBillingPortal', () => {
  it('opens the portal only for someone who has a customer', async () => {
    const store = new MemoryStore();
    const portal = new OpenBillingPortal(store, new FakeGateway());
    expect(await portal.run('u1', `${origin}/account`)).toBeNull();
    store.customers.set('u1', 'cus_1');
    expect(await portal.run('u1', `${origin}/account`)).toBe(
      `https://billing.stripe.test/cus_1?return=${origin}/account`,
    );
  });
});

describe('HandleBillingEvent', () => {
  const changed = (id: string): BillingEvent => ({
    kind: 'customer_changed',
    id,
    type: 'customer.subscription.updated',
    customerId: 'cus_1',
  });

  function setup() {
    const store = new MemoryStore();
    store.customers.set('u1', 'cus_1');
    const gateway = new FakeGateway();
    return { store, gateway, handle: new HandleBillingEvent(store, gateway, clock) };
  }

  it('rebuilds the learner’s access from Stripe and processes each event once', async () => {
    const { store, gateway, handle } = setup();
    gateway.subs = [sub({ status: 'trialing', periodEnd: isoDate('2026-12-17') })];
    expect(await handle.run(changed('evt_1'))).toBe('synced');
    expect(store.entitlements.get('u1')).toEqual({
      plan: 'pro_monthly',
      activeThrough: isoDate('2026-12-17'),
    });
    expect(store.events.get('evt_1')).toBe('customer.subscription.updated');
    gateway.subs = [];
    expect(await handle.run(changed('evt_1'))).toBe('duplicate');
    expect(store.entitlements.get('u1')?.plan).toBe('pro_monthly');
  });

  it('records events it does not act on, and customers it does not know', async () => {
    const { store, handle } = setup();
    expect(await handle.run({ kind: 'ignored', id: 'evt_2', type: 'product.created' })).toBe(
      'ignored',
    );
    const stranger: BillingEvent = {
      kind: 'customer_changed',
      id: 'evt_3',
      type: 'invoice.paid',
      customerId: 'cus_dashboard',
    };
    expect(await handle.run(stranger)).toBe('unknown_customer');
    expect([...store.events.keys()]).toEqual(['evt_2', 'evt_3']);
  });

  it('grants the lifetime pass and lets running subscriptions end with their period', async () => {
    const { store, gateway, handle } = setup();
    gateway.subs = [
      sub({ id: 'sub_live' }),
      sub({ id: 'sub_ending', cancelAtPeriodEnd: true }),
      sub({ id: 'sub_over', status: 'canceled' }),
    ];
    const paid: BillingEvent = {
      kind: 'lifetime_paid',
      id: 'evt_4',
      type: 'checkout.session.completed',
      customerId: 'cus_1',
      paymentId: 'pi_1',
    };
    expect(await handle.run(paid)).toBe('synced');
    expect(gateway.ended).toEqual(['sub_live']);
    expect(store.entitlements.get('u1')).toEqual({
      plan: 'lifetime',
      activeThrough: null,
    });
  });

  it('takes the lifetime pass back only on a full refund', async () => {
    const { store, handle } = setup();
    store.lifetimes.set('pi_1', { userId: 'u1', refunded: false });
    const refund = (id: string, fully: boolean): BillingEvent => ({
      kind: 'payment_refunded',
      id,
      type: 'charge.refunded',
      customerId: 'cus_1',
      paymentId: 'pi_1',
      fully,
    });
    await handle.run(refund('evt_5', false));
    expect(store.entitlements.get('u1')?.plan).toBe('lifetime');
    await handle.run(refund('evt_6', true));
    expect(store.entitlements.get('u1')).toEqual({ plan: 'free', activeThrough: null });
  });
});

describe('DescribeAccountPlan', () => {
  it('reads as free for someone who has never paid', async () => {
    expect(await new DescribeAccountPlan(new MemoryStore(), clock).run('u1')).toEqual({
      entitlement: { plan: 'free', activeThrough: null },
      pro: false,
      billing: false,
    });
  });

  it('shows a subscriber their plan and the way to manage it', async () => {
    const store = new MemoryStore();
    store.customers.set('u1', 'cus_1');
    store.entitlements.set('u1', { plan: 'pro_annual', activeThrough: isoDate('2027-12-01') });
    expect(await new DescribeAccountPlan(store, clock).run('u1')).toMatchObject({
      pro: true,
      billing: true,
    });
  });
});

describe('ReadPremiumLesson', () => {
  const bodies = {
    open: (id: string) => Promise.resolve(id === 'book/one/lesson' ? 'body' : null),
  };

  it('asks a guest to sign in and a free learner to upgrade', async () => {
    const store = new MemoryStore();
    const read = new ReadPremiumLesson(store, bodies, clock);
    expect(await read.run({ lessonId: 'book/one/lesson', userId: null })).toEqual({
      status: 'sign_in',
    });
    expect(await read.run({ lessonId: 'book/one/lesson', userId: 'u1' })).toEqual({
      status: 'locked',
    });
    store.entitlements.set('u1', { plan: 'pro_monthly', activeThrough: isoDate('2026-12-09') });
    expect(await read.run({ lessonId: 'book/one/lesson', userId: 'u1' })).toEqual({
      status: 'locked',
    });
  });

  it('opens the lesson for Pro, and only real lesson addresses', async () => {
    const store = new MemoryStore();
    store.entitlements.set('u1', { plan: 'lifetime', activeThrough: null });
    const read = new ReadPremiumLesson(store, bodies, clock);
    expect(await read.run({ lessonId: 'book/one/lesson', userId: 'u1' })).toEqual({
      status: 'ok',
      body: 'body',
    });
    expect(await read.run({ lessonId: 'book/one/other', userId: 'u1' })).toEqual({
      status: 'not_found',
    });
    expect(await read.run({ lessonId: '../secret/x/y', userId: 'u1' })).toEqual({
      status: 'not_found',
    });
  });
});
