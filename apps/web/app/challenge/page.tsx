import type { Metadata } from 'next';
import Link from 'next/link';
import { ChallengePanel } from '../../components/challenge-panel';
import { NOINDEX } from '../../lib/seo';

export const metadata: Metadata = { title: 'Weekly challenge', ...NOINDEX };

// Prerendered like every page: the questions come from /api/challenge in the browser.
export default function ChallengePage() {
  return (
    <section className="mx-auto max-w-2xl px-6 pb-24 pt-10">
      <h1 className="rise mb-2 font-display text-4xl">Weekly challenge</h1>
      <p className="mb-8 text-muted">
        Ten questions from the lessons you finished in the last four weeks, mixed across your
        courses. One try a week; each one counts toward the courses it draws on.{' '}
        <Link href="/help#quizzes" className="underline decoration-line underline-offset-4">
          How it works
        </Link>
      </p>
      <ChallengePanel />
    </section>
  );
}
