'use client';
// One line after a trip to Stripe or the checkout route: why the learner is back on this page.
import { useEffect, useState } from 'react';
import { soldOutNotice } from '../lib/plans';
import { SITE } from '../lib/site';

const MESSAGES: Record<string, string> = {
  'sign-in': 'Sign in first, then pick your plan again.',
  cancelled: 'Checkout was cancelled. Nothing was charged.',
  'sold-out': soldOutNotice(),
  unavailable: 'Payments are not open yet. Please try again soon.',
  closed: 'This is a private test site. Plans are on sale at arcadia.example.com.',
  unknown: 'That plan is not on sale. Pick one below.',
  success:
    'Thank you! Your plan opens as soon as Stripe confirms the payment, usually within seconds.',
  already: `You already have ${SITE.billing.tierName}. Change or cancel your plan with Manage billing.`,
};

export function CheckoutNotice() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('checkout');
    if (code === null) return;
    setMessage(MESSAGES[code] ?? null);
    url.searchParams.delete('checkout');
    window.history.replaceState(window.history.state, '', url);
  }, []);
  if (!message) return null;
  return (
    <p
      role="status"
      className="rise mb-8 rounded-2xl border border-line bg-surface px-5 py-3 text-sm"
    >
      {message}
    </p>
  );
}
