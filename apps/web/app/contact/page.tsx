import type { Metadata } from 'next';
import { CONTACT_TOPICS, MAX_CONTACT_MESSAGE } from '@arcadia/application';
import { ContactForm } from '../../components/contact-form';
import { staticMeta } from '../../lib/seo';
import { COMMUNITY } from '../../lib/community';

export const metadata: Metadata = staticMeta('/contact');

export default function ContactPage() {
  return (
    <section className="mx-auto max-w-2xl px-6 pb-24 pt-10">
      <header className="rise">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">Contact</p>
        <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">Write to us.</h1>
        <p className="mt-4 text-muted">
          Questions about a course, billing and refunds, privacy requests, or something that is not
          working: every message is read, and the reply comes by email.
        </p>
      </header>
      {COMMUNITY && (
        <p className="rise mt-4 text-muted">
          To talk with the author and other learners, join{' '}
          <a href={COMMUNITY.href} rel="noopener" className="underline hover:text-ink">
            {COMMUNITY.name}
          </a>
          . For anything about your account or a payment, use the form below.
        </p>
      )}
      <ContactForm topics={CONTACT_TOPICS} maxMessage={MAX_CONTACT_MESSAGE} />
    </section>
  );
}
