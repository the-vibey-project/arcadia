// The facts the terms, privacy and refund pages state, kept in one place so the pages, the
// pricing page and the footer never disagree. Not legal advice: a lawyer should
// read the pages before Stripe goes live.
import { PLAN_OFFERS } from '@arcadia/domain';

/** Who sells Pro. Its employer number is deliberately not published. */
export const SELLER = 'Example Learning LLC';
export const GOVERNING_STATE = 'Delaware';
export const LEGAL_UPDATED = '13 December 2026';
/** The first payment of a yearly plan or the lifetime pass is refundable for this long. */
export const REFUND_WINDOW_DAYS = 14;
export const TRIAL_DAYS = PLAN_OFFERS.pro_monthly.trialDays;
export const MINIMUM_AGE = 13;

export const LEGAL_LINKS = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/refunds', label: 'Refunds' },
  { href: '/contact', label: 'Contact' },
] as const;
