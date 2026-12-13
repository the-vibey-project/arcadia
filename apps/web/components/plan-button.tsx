'use client';
// A pricing card's button. Signed in, it posts the plan to /api/billing/checkout, which sends
// the learner to Stripe. A guest is asked to sign in first; the plan they picked is kept for
// this tab, so once they are back the checkout starts without a second click.
import { useEffect, useRef } from 'react';
import { openSignIn, useAccount } from './account';

const PICKED = 'arcadia.checkout.plan';

export function PlanButton(props: {
  readonly plan: string;
  readonly label: string;
  readonly featured?: boolean;
}) {
  const account = useAccount();
  const form = useRef<HTMLFormElement>(null);
  const style = props.featured
    ? 'bg-ink text-bg hover:opacity-90'
    : 'border border-line text-ink hover:border-accent-3';
  const className = `mt-6 inline-flex w-full justify-center rounded-full px-5 py-2.5 text-sm font-semibold transition ${style}`;

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    if (window.sessionStorage.getItem(PICKED) !== props.plan) return;
    window.sessionStorage.removeItem(PICKED);
    form.current?.requestSubmit();
  }, [account.status, props.plan]);

  if (account.status === 'signed-in') {
    return (
      <form ref={form} method="post" action="/api/billing/checkout">
        <input type="hidden" name="plan" value={props.plan} />
        <button type="submit" className={className}>
          {props.label}
        </button>
      </form>
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        window.sessionStorage.setItem(PICKED, props.plan);
        openSignIn();
      }}
      // Until the browser knows who is here, keep the space without a button that may change.
      className={`${className} ${account.status === 'unknown' ? 'invisible' : ''}`}
    >
      {props.label}
    </button>
  );
}
