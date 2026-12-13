import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '../../components/legal-page';
import { REFUND_WINDOW_DAYS, TRIAL_DAYS } from '../../lib/legal';
import { planName, refundableNames, subscriptionOffers } from '../../lib/plans';
import { staticMeta } from '../../lib/seo';
import { SITE } from '../../lib/site';

export const metadata: Metadata = staticMeta('/refunds');

const TIER = SITE.billing.tierName;
/** "Pro monthly or Pro yearly": the subscriptions on sale. */
const SUBSCRIPTION = subscriptionOffers()
  .map((offer) => planName(offer.plan))
  .join(' or ');
const REFUNDABLE = refundableNames();

export default function RefundsPage() {
  return (
    <LegalPage kicker="Refunds" title="Refund policy">
      {SUBSCRIPTION !== '' && TRIAL_DAYS > 0 ? (
        <>
          <h2>Try it first</h2>
          <p>
            Your first {SUBSCRIPTION} subscription starts with {TRIAL_DAYS} days free. Cancel before
            the trial ends and you are never charged. The free days come once per account: if you
            subscribe again later, the first payment is taken when you subscribe.
          </p>
        </>
      ) : null}

      {SUBSCRIPTION === '' ? null : (
        <>
          <h2>Cancel any time</h2>
          <p>
            Cancel from your <Link href="/account">account page</Link>. {TIER} stays open to the end
            of the period you have paid for, and nothing more is charged.
          </p>
        </>
      )}

      {REFUNDABLE === '' ? null : (
        <>
          <h2>{REFUND_WINDOW_DAYS} days to change your mind</h2>
          <p>
            The first payment for {REFUNDABLE} is refunded in full if you ask within{' '}
            {REFUND_WINDOW_DAYS} days of paying. A refund closes that plan.
          </p>
        </>
      )}

      <h2>What is not refunded</h2>
      <p>
        Monthly payments, renewals of any plan, and partly used periods are not refunded. Cancelling
        stops the next charge instead.
      </p>

      <h2>How to ask</h2>
      <p>
        Use the <Link href="/contact">contact form</Link>, choose “Billing or refund”, and write
        from the email address on your account. Refunds go back to the card or account you paid
        with, through Stripe, and usually arrive within 5 to 10 business days.
      </p>
      <p>Where the law where you live gives you more, you have that too.</p>
    </LegalPage>
  );
}
