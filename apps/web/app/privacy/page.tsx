import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '../../components/legal-page';
import { COMMUNITY } from '../../lib/community';
import { MINIMUM_AGE, SELLER } from '../../lib/legal';
import { staticMeta } from '../../lib/seo';
import { SITE } from '../../lib/site';

export const metadata: Metadata = staticMeta('/privacy');

export default function PrivacyPage() {
  return (
    <LegalPage kicker="Privacy" title="Privacy policy">
      <p>
        {SITE.name} is run by {SELLER}. This page says what the site keeps about you, why, and who
        helps us run it. We do not sell your information or show advertising. We count visits with
        Cloudflare Web Analytics, which sets no cookies and does not identify you.
      </p>

      <h2>Without an account</h2>
      <p>
        You can read the free chapters without telling us anything. Your progress is kept in your
        own browser’s storage, on your device, and is not sent to us.
      </p>

      <h2>When you make an account</h2>
      <ul>
        <li>
          <strong>Your name and email address</strong>, from the way you sign in. If you sign in
          with Google, Microsoft, GitHub or Apple, that service tells us your name and email
          address, and a picture if it shares one, and gives us sign-in tokens for your account
          there. We keep those tokens with your account but use them for nothing beyond signing you
          in. If you use a passkey, we keep its public key, a name for it, and what kind of device
          holds it; your fingerprint or face never leaves your device. If you sign in by email link,
          we send the link to your address.
        </li>
        <li>
          <strong>Your progress</strong>: which lessons you have finished and when, so it follows
          you between devices.
        </li>
        <li>
          <strong>Your practice results</strong>: whether your first answer to each practice check
          was right, and when you gave it. The answer you chose is not kept.
        </li>
        <li>
          <strong>Your habits</strong>: your time zone, the XP you earn and the review cards you do
          each day, so your streak and level can be worked out, and when each review card is next
          due.
        </li>
        <li>
          <strong>Your plan</strong>: whether you have Pro and until when, and the reference that
          links your account to your Stripe customer record.
        </li>
        <li>
          <strong>Sign-in records</strong>: the sessions that keep you signed in, with the browser
          and network address they came from, so you can be signed in safely. They are kept with
          your account.
        </li>
      </ul>

      <h2>When you pay</h2>
      <p>
        Stripe takes payments for us. Your card or bank details go to Stripe, never to us. We
        receive what we need to give you Pro: your plan, its dates, and notices of payments, refunds
        and cancellations, whose reference numbers we keep so none is handled twice. Stripe keeps
        the records of your payments, as tax law requires, under its own privacy policy. To work out
        sales tax, Stripe also asks for your billing address, which it keeps with your payment
        records; we do not keep it.
      </p>

      <h2>When you write to us</h2>
      <p>
        The <Link href="/contact">contact form</Link> sends your name, email address and message to
        our inbox by email. Cloudflare Turnstile checks that a person, not a program, sent it, using
        signals from your browser.
      </p>

      <h2>The daily email</h2>
      <p>
        If you have an account, we may send you one short email in your morning, by your own time
        zone, when there is something to do: how many review cards are due and the streak you could
        keep, with a link to your daily review. It holds no lesson text and no answers, and it comes
        only on days with something to say. Every one has a link that stops them in one click, and
        your account page has a switch that turns them off and on.
      </p>
      <h2>Certificates</h2>
      <p>
        A certificate shows the name you give it when you claim it, with the course, its hours, your
        grade and the date. Anyone with the certificate’s link can see those, and nothing else about
        you. Deleting your account deletes your certificates.
      </p>

      <h2>Assignments</h2>
      <p>
        Each assignment is a multiple-choice quiz, scored by the site itself the moment you send
        your answers. We keep your best score, how many times you have taken it and when you last
        took it, to work out your course grade; your answers go to no one else. If you sent a
        written or code assignment before quizzes replaced them, we still keep what you sent and its
        grade with your account. Nothing reads them any more, and they are deleted with your
        account.
      </p>

      <h2>Challenges and final assessments</h2>
      <p>
        For the weekly challenge and each course’s final assessment we keep your best score, how
        many times you have taken it, when you last did, and which courses a challenge drew on. The
        answers you chose are not kept.
      </p>

      <h2>The podcast feed</h2>
      <p>
        With Pro, you can add each course to a podcast app through a private link made for you.
        Whoever has the link can fetch that course’s episodes while your Pro lasts, so keep it to
        yourself; “Reset my podcast links” on your account page stops every old link at once. The
        podcast app you choose fetches the feed and the audio from us, under its own privacy policy.
        We keep only a number that changes when you reset your links. The feeds ask podcast
        directories not to list them.
      </p>

      {COMMUNITY && (
        <>
          <h2>The community</h2>
          <p>
            We link to {COMMUNITY.name}, where learners can talk with the author and each other. It
            is a separate service, under its own terms and privacy policy. Joining is up to you; we
            never tell it who you are on this site, and nothing you write there reaches your account
            here.
          </p>
        </>
      )}

      <h2>Who helps us run the site</h2>
      <ul>
        <li>
          <strong>Cloudflare</strong> hosts the site, its database and its files, and protects the
          contact form.
        </li>
        <li>
          <strong>Stripe</strong> handles payments, subscriptions and refunds.
        </li>
        <li>
          <strong>Brevo</strong> delivers our emails: sign-in links, contact messages and the daily
          email.
        </li>
        <li>
          <strong>Google, Microsoft, GitHub and Apple</strong>, only if you choose to sign in with
          them.
        </li>
      </ul>
      <p>They handle your information to provide their service to us, and for nothing else.</p>

      <h2>Cookies and storage</h2>
      <p>
        Three cookies come with signing in: one keeps you signed in, one briefly remembers your
        session so pages load faster, and one remembers for 30 days which way you last signed in, so
        the sign-in sheet can suggest it. Your browser’s storage keeps your progress, your name and
        email address once you have signed in on this device (so pages can show you as signed in
        straight away), whether you have closed the reminder to save your progress, which
        achievements this device has already celebrated, the answers you have chosen in a quiz until
        you send them, and, for one visit, the plan you picked before signing in. There are no
        advertising or analytics cookies, so there is nothing to opt out of.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your account while you have it. When an account is deleted, everything above is
        deleted with it: its progress, practice results, habits, quiz and assessment scores,
        certificates, podcast links, sign-in records and plan. Stripe keeps the records of payments
        as tax law requires. When something on the site fails, the error, which can include an email
        address, may stay in Cloudflare’s logs for a few days.
      </p>

      <h2>Young learners</h2>
      <p>
        Accounts are for people {MINIMUM_AGE} or older. Learners aged {MINIMUM_AGE} to 17 need a
        parent or guardian’s agreement. If we learn that an account belongs to someone younger than{' '}
        {MINIMUM_AGE}, we delete it.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask for a copy of what we keep about you, ask us to correct it, or ask us to delete
        your account, through the <Link href="/contact">contact form</Link> with “Privacy request”.
        We answer every request, wherever you live.
      </p>

      <h2>Changes</h2>
      <p>
        When this policy changes, the date at the top changes with it. If a change affects what we
        keep or who we share it with, we will say so on the site first.
      </p>
    </LegalPage>
  );
}
