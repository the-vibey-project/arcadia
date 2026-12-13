import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '../../components/legal-page';
import { GOVERNING_STATE, MINIMUM_AGE, SELLER, TRIAL_DAYS } from '../../lib/legal';
import { currencyName } from '../../lib/money';
import { planName, subscriptionNames, subscriptionOffers } from '../../lib/plans';
import { staticMeta } from '../../lib/seo';
import { SITE } from '../../lib/site';

export const metadata: Metadata = staticMeta('/terms');

const TIER = SITE.billing.tierName;
const SUBSCRIPTIONS = subscriptionNames();
const RENEW = subscriptionOffers().length > 1 ? 'renew' : 'renews';

export default function TermsPage() {
  return (
    <LegalPage kicker="Terms" title="Terms of use">
      <p>
        {SITE.name} is run by {SELLER} (“we”, “us”). These terms cover using the site and buying{' '}
        {TIER}. By making an account or buying {TIER} you agree to them.
      </p>

      <h2>Who can use the site</h2>
      <p>
        Anyone can read the free chapters without an account. To make an account you must be{' '}
        {MINIMUM_AGE} or older. If you are under 18, a parent or guardian must agree to these terms
        for you, and only they may buy {TIER}. Keep your sign-in methods to yourself: an account is
        for one person.
      </p>

      <h2>What {TIER} includes</h2>
      <p>
        {TIER} opens every lesson in every course, with its slides, practice checks and, where a
        book has an audiobook, its narration. Courses grow and change: we may add, revise or retire
        lessons.
        {SITE.billing.lifetime.enabled &&
          ` ${planName('lifetime')} keeps ${TIER} open for as long as ${SITE.name} offers ${TIER}, with no further payments.`}
      </p>

      <h2>Payment and automatic renewal</h2>
      <p>
        Prices are shown on the <Link href="/pricing">pricing page</Link>, in {currencyName()},
        before sales tax. Where sales tax applies, Stripe works it out from your billing address and
        adds it at checkout, so you see the total before you pay. Stripe takes the payment; we never
        see your card.
      </p>
      {SUBSCRIPTIONS === '' ? null : (
        <p>
          {SUBSCRIPTIONS} <strong>{RENEW} automatically</strong>, at the price you signed up for,
          until you cancel.
          {TRIAL_DAYS > 0
            ? ` Your first ${TIER} subscription starts with ${String(TRIAL_DAYS)} days free: cancel before the trial ends and you are not charged. The free days come once per account, so if you subscribe again later you are charged when you subscribe.`
            : ''}{' '}
          A new price applies to new sign-ups; if we ever need to change yours, we will tell you
          before it applies.
        </p>
      )}

      <h2>Cancelling</h2>
      <p>
        Cancel any time from your <Link href="/account">account page</Link>. {TIER} stays open to
        the end of the period you have paid for, and nothing more is charged.
      </p>

      <h2>Refunds</h2>
      <p>
        See the <Link href="/refunds">refund policy</Link>.
      </p>

      <h2>Using the courses</h2>
      <p>
        The courses come from our authors’ books and code, and their text, audio and code remain
        ours or our authors’. Your account lets you study them yourself. Please don’t share your
        account, copy or download courses in bulk, republish lessons, or try to get past the parts
        of the site that are for {TIER} members.
      </p>
      <p>
        What you write on the site, such as answers, stays yours. You let us store it and use it to
        run the site for you.
      </p>

      <h2>Our part</h2>
      <p>
        We work to keep the site accurate and running, but it is provided as it is, without promises
        beyond those in these terms. As far as the law allows, we are not liable for indirect
        losses, and our total liability to you is limited to what you paid us in the twelve months
        before the claim. Nothing here limits rights the law gives you that cannot be limited.
      </p>
      <p>
        We may suspend or close an account that breaks these terms, and we will refund any unused
        paid period if we close an account without cause.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these terms. The date at the top shows the latest version; if a change matters
        for paying members, we will say so on the site before it takes effect.
      </p>

      <h2>Law</h2>
      <p>These terms are governed by the laws of {GOVERNING_STATE}.</p>

      <h2>Questions</h2>
      <p>
        Write to us through the <Link href="/contact">contact form</Link>.
      </p>
    </LegalPage>
  );
}
