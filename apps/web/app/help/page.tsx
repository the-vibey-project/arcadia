// How the habit and assessment features work, in the site's voice, with the numbers the site
// enforces (lib/help.ts). Public and prerendered; each feature's page links to its section.
import type { Metadata } from 'next';
import Link from 'next/link';
import { HELP } from '../../lib/help';
import { staticMeta } from '../../lib/seo';

export const metadata: Metadata = staticMeta('/help');

const { xp, freezes, review, challenge } = HELP;

export default function HelpPage() {
  return (
    <article className="mx-auto max-w-3xl px-6 pb-24 pt-10">
      <header className="rise">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-bridge">Help</p>
        <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">How it works</h1>
        <p className="mt-4 text-muted">
          Streaks, XP, the daily review, quizzes, grades and certificates, in a few lines each.
        </p>
      </header>
      <div className="lesson-prose mt-10">
        <h2 id="streaks">Streaks and freezes</h2>
        <p>
          Your streak counts the days in a row you have learned something: finished a lesson,
          reviewed cards, or taken a quiz, a challenge or a final assessment. Answering a lesson’s
          practice check earns XP but does not count the day on its own. Days follow your own time
          zone, and today never breaks a streak: it is still open.
        </p>
        {/* "one" is STARTING_FREEZES, which test/help.test.ts pins at 1. */}
        <p>
          A freeze covers a day you miss. You start with one, earn one for every {freezes.perDays}{' '}
          days of streak, and hold at most {freezes.max}. A missed day spends one by itself; only a
          missed day with none left starts the streak again.
        </p>

        <h2 id="xp">XP and levels</h2>
        <p>
          Finishing a lesson earns {xp.lesson} XP, once per lesson. A practice check you get right
          the first time earns {xp.check}, and each card you review earns {xp.reviewCard}. Your
          first try at a quiz earns {xp.quiz}, a week’s challenge {xp.challenge}, and your first
          final assessment in a course {xp.finalAssessment}.
        </p>
        <p>
          Levels ask a little more each time:{' '}
          {HELP.levels
            .map((l) => `level ${String(l.level)} at ${l.xp.toLocaleString('en')} XP`)
            .join(', ')}
          , and each level after that asks 100 XP more than the one before.
        </p>

        <h2 id="review">The daily review</h2>
        <p>
          Every lesson you finish adds flashcards to your <Link href="/review">daily review</Link>.
          Each day it shows up to {review.due} cards that are due and {review.fresh} new ones. Rate
          how well you remembered each card, and it comes back just before you would forget it: soon
          when it was hard, weeks later when it was easy. Cards from Pro lessons need Pro; if Pro
          ends, they rest, and their schedule is kept for when you return.
        </p>

        <h2 id="quizzes">Quizzes and the weekly challenge</h2>
        <p>
          Each week of a graded course ends with a quiz: multiple choice, scored the moment you send
          it. You can take it once every {HELP.retakeHours} hours and your best score counts.
          Quizzes come with Pro.
        </p>
        <p>
          The <Link href="/challenge">weekly challenge</Link> asks up to {challenge.questions}{' '}
          questions from the lessons you finished in the last {challenge.windowDays} days, mixed
          across your courses. One try a week; it counts toward every course it drew on.
        </p>

        <h2 id="grades">Grades and the final assessment</h2>
        <p>
          A graded course’s grade combines its quizzes, the final assessment, the weekly challenges
          and the lessons’ practice checks; each course’s syllabus shows the shares. You pass with{' '}
          {HELP.passPercent}% or more, once you have finished every lesson and taken every quiz, the
          final assessment and enough weekly challenges. The final assessment opens when you have
          finished the lessons and taken those challenges; it too can be taken once a day, and your
          best score counts.
        </p>

        <h2 id="certificates">Certificates</h2>
        <p>
          Pass a course and you can claim its certificate, with the name you want printed on it. It
          shows the course, its hours, your grade and the date, and it has a public page anyone can
          open to check it is real. A certificate is issued once and does not change.
        </p>

        <p>
          Something here unclear, or not working as described?{' '}
          <Link href="/contact">Tell us</Link>.
        </p>
      </div>
    </article>
  );
}
