import type { Metadata } from 'next';
import Link from 'next/link';
import type { PlanOffer } from '@arcadia/domain';
import { currencyName, formatPrice } from '../../lib/money';
import { annualSaving, OFFERS, planName, renewalNotice, seatsLine } from '../../lib/plans';
import { SITE } from '../../lib/site';
import { CheckoutNotice } from '../../components/checkout-notice';
import { PlanButton } from '../../components/plan-button';
import { staticMeta } from '../../lib/seo';
import { COMMUNITY } from '../../lib/community';

export const metadata: Metadata = staticMeta('/pricing');

const TIER = SITE.billing.tierName;

interface Card {
  readonly offer: PlanOffer;
  readonly name: string;
  readonly per: string;
  readonly note: string;
  readonly button: string;
  readonly featured?: boolean;
}

/** A subscription card's note: its trial, if it has one, then how it is billed. */
function note(offer: PlanOffer, billed: string): string {
  if (offer.trialDays === 0) return `${billed.charAt(0).toUpperCase()}${billed.slice(1)}.`;
  return `${String(offer.trialDays)} days free on your first subscription, then ${billed}.`;
}

const button = (offer: PlanOffer, otherwise: string) =>
  offer.trialDays > 0 ? `Start your ${String(offer.trialDays)}-day free trial` : otherwise;

function card(offer: PlanOffer): Card {
  const name = planName(offer.plan);
  switch (offer.plan) {
    case 'pro_monthly':
      return {
        offer,
        name,
        per: 'a month',
        note: note(offer, 'billed monthly'),
        button: button(offer, 'Subscribe monthly'),
      };
    case 'pro_annual': {
      const saving = annualSaving();
      return {
        offer,
        name,
        per: 'a year',
        note: note(
          offer,
          saving === null ? 'billed yearly' : `${String(saving)}% less than monthly`,
        ),
        button: button(offer, 'Subscribe yearly'),
        featured: true,
      };
    }
    case 'lifetime': {
      const seats = seatsLine();
      return {
        offer,
        name,
        per: 'once',
        note: `${TIER} for good, ${seats ?? 'with one payment'}.`,
        button: `Get ${name}`,
      };
    }
  }
}

/** One card per plan on sale (billing in arcadia.config.ts), in order: monthly, yearly, lifetime. */
const CARDS: readonly Card[] = OFFERS.map(card);
const RENEWAL = renewalNotice();

export default function PricingPage() {
  return (
    <section className="mx-auto max-w-5xl px-6 pb-24 pt-10">
      <CheckoutNotice />
      <header className="rise max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">Pricing</p>
        <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">
          One plan opens every course.
        </h1>
        <p className="mt-4 text-muted">
          The first chapter of every course is free, with no account needed. {TIER} opens every
          lesson, with its slides, practice checks and narration wherever a book has an audiobook.
        </p>
        <p className="mt-3 text-muted">
          Every graded course has a syllabus with real hours, a quiz each week, a final assessment
          and a course grade, and ends in a certificate anyone can check.
        </p>
      </header>
      {CARDS.length === 0 ? (
        <p className="mt-12 text-muted">{TIER} is not on sale yet. Please check back soon.</p>
      ) : null}
      <div
        className={`mt-12 grid gap-5 ${CARDS.length === 3 ? 'md:grid-cols-3' : 'max-w-3xl md:grid-cols-2'}`}
      >
        {CARDS.map((card) => (
          <article
            key={card.offer.plan}
            className={`rise flex flex-col rounded-3xl border bg-surface p-6 ${card.featured ? 'border-accent-3' : 'border-line'}`}
          >
            <h2 className="font-display text-2xl">{card.name}</h2>
            <p className="mt-4">
              <span className="font-display text-4xl">{formatPrice(card.offer.cents)}</span>{' '}
              <span className="text-muted">{card.per}</span>
            </p>
            <p className="mt-3 flex-1 text-sm text-muted">{card.note}</p>
            <PlanButton
              plan={card.offer.plan}
              label={card.button}
              {...(card.featured ? { featured: true } : {})}
            />
          </article>
        ))}
      </div>
      <p className="mt-10 max-w-2xl text-sm text-muted">
        {RENEWAL === '' ? '' : `${RENEWAL} `}By paying you agree to the{' '}
        <Link href="/terms" className="underline hover:text-ink">
          Terms
        </Link>{' '}
        and the{' '}
        <Link href="/refunds" className="underline hover:text-ink">
          Refund policy
        </Link>
        .
      </p>
      <p className="mt-3 max-w-2xl text-sm text-faint">
        {RENEWAL === ''
          ? ''
          : `Cancel any time from your account: ${TIER} stays open through the period you paid for. `}
        Prices are in {currencyName()}, plus sales tax where it applies. Payments are handled by
        Stripe; this site never sees your card.
      </p>
      {COMMUNITY && (
        <p className="mt-3 max-w-2xl text-sm text-faint">
          Questions before you start? Ask the author and other learners in{' '}
          <a href={COMMUNITY.href} rel="noopener" className="underline hover:text-ink">
            {COMMUNITY.name}
          </a>
          .
        </p>
      )}
    </section>
  );
}
