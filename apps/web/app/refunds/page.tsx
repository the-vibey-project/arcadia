import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '../../components/legal-page';
import { FOUNDING_MEMBER } from '../../lib/flags';
import { REFUND_WINDOW_DAYS, TRIAL_DAYS } from '../../lib/legal';
import { staticMeta } from '../../lib/seo';

export const metadata: Metadata = staticMeta('/refunds');

export default function RefundsPage() {
  return (
    <LegalPage kicker="Refunds" title="Refund policy">
      <h2>Try it first</h2>
      <p>
        Your first Pro monthly or Pro yearly subscription starts with {TRIAL_DAYS} days free. Cancel
        before the trial ends and you are never charged. The free days come once per account: if you
        subscribe again later, the first payment is taken when you subscribe.
      </p>

      <h2>Cancel any time</h2>
      <p>
        Cancel from your <Link href="/account">account page</Link>. Pro stays open to the end of the
        period you have paid for, and nothing more is charged.
      </p>

      <h2>{REFUND_WINDOW_DAYS} days to change your mind</h2>
      <p>
        The first payment for Pro yearly
        {FOUNDING_MEMBER ? ', and the Founding Member pass, are' : ' is'} refunded in full if you
        ask within {REFUND_WINDOW_DAYS} days of paying. A refund closes that plan.
      </p>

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
