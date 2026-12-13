import type { Metadata } from 'next';
import Link from 'next/link';
import { ReviewSession } from '../../components/review-session';
import { NOINDEX } from '../../lib/seo';

export const metadata: Metadata = { title: 'Daily review', ...NOINDEX };

// Prerendered like every page: the cards come from /api/review in the browser, after sign-in.
export default function ReviewPage() {
  return (
    <section className="mx-auto max-w-2xl px-6 pb-24 pt-10">
      <h1 className="rise mb-2 font-display text-4xl">Daily review</h1>
      <p className="mb-8 text-muted">
        A few cards from the lessons you have finished, each one just before you would forget it.{' '}
        <Link href="/help#review" className="underline decoration-line underline-offset-4">
          How it works
        </Link>
      </p>
      <ReviewSession />
      <p className="mt-10 text-muted">
        <Link
          href="/challenge"
          className="underline decoration-line underline-offset-4 hover:decoration-accent-3"
        >
          This week’s challenge
        </Link>
      </p>
    </section>
  );
}
