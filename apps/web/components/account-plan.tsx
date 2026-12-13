'use client';
// The account page: which plan this learner has, through when, and the way to Stripe's
// Customer Portal. Back from Checkout, it asks again every two seconds for a little while,
// because the plan changes when Stripe's webhook arrives, not when the browser does.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Plan } from '@arcadia/domain';
import { planName } from '../lib/plans';
import { SITE } from '../lib/site';
import { openSignIn, useAccount } from './account';

interface PlanView {
  readonly plan: Plan;
  readonly activeThrough: string | null;
  readonly pro: boolean;
  readonly billing: boolean;
  /** Given, not bought: the site owner's own accounts. */
  readonly complimentary?: boolean;
}

const TIER = SITE.billing.tierName;

/** The plan's name from the site's settings: "Free", "Pro monthly", "Pro yearly", "Lifetime". */
const NAMES: Record<Plan, string> = {
  free: 'Free',
  pro_monthly: planName('pro_monthly'),
  pro_annual: planName('pro_annual'),
  lifetime: planName('lifetime'),
};

const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    dateStyle: 'long',
  });

const nameOf = (view: PlanView) =>
  view.complimentary ? `${TIER}, complimentary` : NAMES[view.plan];

function describe(view: PlanView): string {
  if (view.complimentary) return 'Every lesson, on the house.';
  if (view.plan === 'lifetime') return 'Every lesson, for good. Thank you.';
  if (view.activeThrough === null) return 'The first chapter of every course is free.';
  const day = longDate(view.activeThrough);
  return view.pro ? `Every lesson is open through ${day}.` : `Your ${TIER} access ended on ${day}.`;
}

export function AccountPlan() {
  const account = useAccount();
  const [view, setView] = useState<PlanView | 'error' | null>(null);

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    let live = true;
    let tries = new URLSearchParams(window.location.search).get('checkout') === 'success' ? 8 : 1;
    const load = async () => {
      tries -= 1;
      const response = await fetch('/api/account/plan', { cache: 'no-store' });
      if (!live) return;
      if (!response.ok) {
        setView('error');
        return;
      }
      const next = await response.json<PlanView>();
      setView(next);
      if (!next.pro && tries > 0) window.setTimeout(() => void load(), 2000);
    };
    void load().catch(() => {
      if (live) setView('error');
    });
    return () => {
      live = false;
    };
  }, [account.status]);

  if (account.status === 'unknown') return null;
  if (account.status === 'guest') {
    return (
      <div className="rise rounded-3xl border border-line bg-surface p-8">
        <p className="text-muted">Sign in to see your plan.</p>
        <button
          type="button"
          onClick={openSignIn}
          className="mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg hover:opacity-90"
        >
          Sign in
        </button>
      </div>
    );
  }
  if (view === 'error') {
    return <p className="text-muted">Your plan could not be loaded. Please refresh the page.</p>;
  }
  if (view === null) return <p className="text-muted">Loading your plan…</p>;
  return (
    <div className="rise rounded-3xl border border-line bg-surface p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">Your plan</p>
      <h2 className="mt-3 font-display text-3xl">{nameOf(view)}</h2>
      <p className="mt-3 text-muted">{describe(view)}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        {view.billing ? (
          <form method="post" action="/api/billing/portal">
            <button
              type="submit"
              className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg hover:opacity-90"
            >
              Manage billing
            </button>
          </form>
        ) : null}
        {view.pro ? null : (
          <Link
            href="/pricing"
            className="rounded-full border border-line px-5 py-2.5 text-sm hover:border-accent-3"
          >
            See plans
          </Link>
        )}
      </div>
    </div>
  );
}
