// The facts the terms, privacy and refund pages state, kept in one place so the pages, the
// pricing page and the footer never disagree. They come from the site's settings
// (`legal` and `billing` in arcadia.config.ts). Not legal advice: a lawyer should read the
// pages before Stripe goes live.
import { trialDaysOf } from './plans';
import { SITE } from './site';

/** Who sells the paid tier and runs the site. */
export const SELLER = SITE.legal.seller;
/** Whose law governs the terms, e.g. "Delaware" or "England and Wales". */
export const GOVERNING_STATE = SITE.legal.governingLaw;
export const LEGAL_UPDATED = SITE.legal.updated;
/** False until the operator says a lawyer has read the pages (`legal.reviewed`). */
export const LEGAL_REVIEWED = SITE.legal.reviewed;
/** The first payment of a yearly plan or the lifetime plan is refundable for this long. */
export const REFUND_WINDOW_DAYS = SITE.legal.refundWindowDays;
/** Free days before a first subscription's first charge (lib/plans.ts, `trialDaysOf`). */
export const TRIAL_DAYS = trialDaysOf(SITE.billing);
export const MINIMUM_AGE = SITE.legal.minimumAge;

export const LEGAL_LINKS = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/refunds', label: 'Refunds' },
  { href: '/contact', label: 'Contact' },
] as const;
