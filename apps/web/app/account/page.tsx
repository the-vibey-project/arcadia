import type { Metadata } from 'next';
import { AccountPlan } from '../../components/account-plan';
import { CheckoutNotice } from '../../components/checkout-notice';
import { DailyEmailSwitch } from '../../components/daily-email-switch';
import { PodcastCard } from '../../components/podcast-card';
import { ProgressPanel } from '../../components/progress-panel';
import { catalog } from '../../lib/catalog';
import { NOINDEX } from '../../lib/seo';

export const metadata: Metadata = { title: 'Your account', ...NOINDEX };

/** The course books, from the build: the panel asks for a grade only for those started. */
const courses = catalog.books.flatMap((b) =>
  b.course ? [{ slug: b.slug, title: b.title, lessonIds: b.course.lessonIds }] : [],
);

export default function AccountPage() {
  return (
    <section className="mx-auto max-w-2xl px-6 pb-24 pt-10">
      <CheckoutNotice />
      <h1 className="rise mb-8 font-display text-4xl">Your account</h1>
      <div className="space-y-6">
        <AccountPlan />
        <ProgressPanel courses={courses} />
        <PodcastCard />
        <DailyEmailSwitch />
      </div>
    </section>
  );
}
