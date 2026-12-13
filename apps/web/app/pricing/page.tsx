import type { Metadata } from 'next';
import Link from 'next/link';
import { PLAN_OFFERS, type PlanOffer } from '@arcadia/domain';
import { FOUNDING_MEMBER } from '../../lib/flags';
import { formatDollars } from '../../lib/money';
import { CheckoutNotice } from '../../components/checkout-notice';
import { PlanButton } from '../../components/plan-button';
import { staticMeta } from '../../lib/seo';
import { COMMUNITY } from '../../lib/community';

export const metadata: Metadata = staticMeta('/pricing');

/** What a year of monthly Pro costs against the yearly price, rounded down. */
const saving = Math.floor(
  (1 - PLAN_OFFERS.pro_annual.cents / (PLAN_OFFERS.pro_monthly.cents * 12)) * 100,
);

interface Card {
  readonly offer: PlanOffer;
  readonly name: string;
  readonly per: string;
  readonly note: string;
  readonly button: string;
  readonly featured?: boolean;
}

const ALL_CARDS: readonly Card[] = [
  {
    offer: PLAN_OFFERS.pro_monthly,
    name: 'Pro monthly',
    per: 'a month',
    note: `${String(PLAN_OFFERS.pro_monthly.trialDays)} days free on your first subscription, then billed monthly.`,
    button: 'Start your free week',
  },
  {
    offer: PLAN_OFFERS.pro_annual,
    name: 'Pro yearly',
    per: 'a year',
    note: `${String(PLAN_OFFERS.pro_annual.trialDays)} days free on your first subscription, then ${String(saving)}% less than monthly.`,
    button: 'Start your free week',
    featured: true,
  },
  {
    offer: PLAN_OFFERS.founding_lifetime,
    name: 'Founding Member',
    per: 'once',
    note: 'Pro for good, for the first 100 members.',
    button: 'Become a Founding Member',
  },
];

/** The Founding card shows only while its flag is on. */
const CARDS = ALL_CARDS.filter(
  (card) => FOUNDING_MEMBER || card.offer.plan !== 'founding_lifetime',
);

export default function PricingPage() {
  return (
    <section className="mx-auto max-w-5xl px-6 pb-24 pt-10">
      <CheckoutNotice />
      <header className="rise max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-bridge">Pricing</p>
        <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">
          One plan opens every course.
        </h1>
        <p className="mt-4 text-muted">
          The first chapter of every course is free, with no account needed. Pro opens every lesson
          in both wings, with its slides, practice checks and narration wherever a book has an
          audiobook.
        </p>
        <p className="mt-3 text-muted">
          Every graded course has a syllabus with real hours, a quiz each week, a final assessment
          and a course grade, and ends in a certificate anyone can check.
        </p>
      </header>
      <div
        className={`mt-12 grid gap-5 ${CARDS.length === 3 ? 'md:grid-cols-3' : 'max-w-3xl md:grid-cols-2'}`}
      >
        {CARDS.map((card) => (
          <article
            key={card.offer.plan}
            className={`rise flex flex-col rounded-3xl border bg-surface p-6 ${card.featured ? 'border-bridge' : 'border-line'}`}
          >
            <h2 className="font-display text-2xl">{card.name}</h2>
            <p className="mt-4">
              <span className="font-display text-4xl">{formatDollars(card.offer.cents)}</span>{' '}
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
        {`Pro monthly and yearly renew automatically until you cancel; on your first subscription, the ${String(PLAN_OFFERS.pro_monthly.trialDays)}-day trial ends before the first charge. By subscribing `}
        you agree to the{' '}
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
        Cancel any time from your account: Pro stays open through the period you paid for. Prices
        are in US dollars, plus sales tax where it applies. Payments are handled by Stripe; this
        site never sees your card.
      </p>
      <p className="mt-3 max-w-2xl text-sm text-faint">
        Questions before you start? Ask the author and other learners in{' '}
        <a href={COMMUNITY.href} rel="noopener" className="underline hover:text-ink">
          {COMMUNITY.name}
        </a>
        .
      </p>
    </section>
  );
}
