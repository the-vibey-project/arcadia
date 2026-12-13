// A graded course's syllabus: its weeks, each week's quiz, how the grade is made and what earns
// the certificate. Public and prerendered, for someone deciding whether to take the course; the
// rules come from the domain (lib/syllabus.ts), so the page states what the site enforces.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { catalog, findBook, freeOffer } from '../../../../lib/catalog';
import { FINAL_RULES, GRADING, syllabusWeeks } from '../../../../lib/syllabus';
import { syllabusMeta } from '../../../../lib/seo';

interface Params {
  readonly params: Promise<{ book: string }>;
}

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.filter((b) => b.syllabus).map((b) => ({ book: b.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const book = findBook((await params).book);
  return book ? syllabusMeta(book) : {};
}

export default async function SyllabusPage({ params }: Params) {
  const book = findBook((await params).book);
  if (!book?.course || !book.syllabus) notFound();
  const weeks = syllabusWeeks(book);
  const free = freeOffer(book).note;
  return (
    <div className="mx-auto max-w-3xl px-6 pb-20">
      <header className="rise pt-8">
        <Link href={`/courses/${book.slug}`} className="text-sm text-muted hover:text-ink">
          {book.title}
        </Link>
        <h1 className="mt-3 font-display text-5xl leading-tight">Syllabus</h1>
        <p className="mt-4 text-muted">
          {book.lessonCount} lessons over {weeks.length} weeks · about{' '}
          {Math.round(book.course.hours)} hours of coursework · {free}
        </p>
        <p className="mt-2 text-sm text-faint">
          The hours count the reading, the checks in each lesson, reviewing their flashcards, the
          quizzes and the final assessment.
        </p>
      </header>

      <section aria-labelledby="weeks-heading" className="mt-12">
        <h2 id="weeks-heading" className="font-display text-3xl">
          Week by week
        </h2>
        <ol className="mt-5 space-y-3">
          {weeks.map((w) => (
            <li key={w.week} className="rounded-2xl border border-line bg-surface p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-faint">
                Week {w.week}
              </p>
              <h3 className="mt-1 font-display text-xl">{w.title}</h3>
              <p className="mt-2 text-sm text-muted">
                {w.lessons} lessons · {w.reading} of reading
              </p>
              {w.quizzes.map((q) => (
                <p key={q.href} className="mt-2 text-sm">
                  Quiz:{' '}
                  <Link href={q.href} className="underline hover:text-ink">
                    {q.title}
                  </Link>{' '}
                  <span className="text-faint">· {q.hours} h · Pro</span>
                </p>
              ))}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="grade-heading" className="mt-14">
        <h2 id="grade-heading" className="font-display text-3xl">
          How the grade is made
        </h2>
        <table className="mt-5 w-full text-left text-sm">
          <thead className="text-faint">
            <tr>
              <th scope="col" className="py-2 pr-4 font-normal">
                Part
              </th>
              <th scope="col" className="py-2 pr-4 font-normal">
                Share
              </th>
              <th scope="col" className="py-2 font-normal">
                What counts
              </th>
            </tr>
          </thead>
          <tbody>
            {GRADING.map((g) => (
              <tr key={g.part} className="border-t border-line align-top">
                <th scope="row" className="py-3 pr-4 font-medium">
                  {g.part}
                </th>
                <td className="py-3 pr-4">{g.percent}%</td>
                <td className="py-3 text-muted">{g.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-muted">
          <Link href="/help#grades" className="underline decoration-line underline-offset-4">
            More on grades and the final assessment
          </Link>
          . You pass with {FINAL_RULES.passPercent}% or more, every lesson finished, every quiz and
          the final assessment taken, and at least {FINAL_RULES.challenges} weekly challenges.
        </p>
      </section>

      <section aria-labelledby="final-heading" className="mt-14">
        <h2 id="final-heading" className="font-display text-3xl">
          The final assessment
        </h2>
        <p className="mt-4 text-muted">
          It opens once you have finished every lesson and taken {FINAL_RULES.challenges} weekly
          challenges that drew on this course, the first at least{' '}
          {FINAL_RULES.firstChallengeDaysOld} days ago. Up to {FINAL_RULES.maxQuestions} questions
          from the whole course, untimed. You can take it once every {FINAL_RULES.retakeHours}{' '}
          hours; your best score counts.
        </p>
      </section>

      <section aria-labelledby="certificate-heading" className="mt-14">
        <h2 id="certificate-heading" className="font-display text-3xl">
          The certificate
        </h2>
        <p className="mt-4 text-muted">
          Pass, and you can claim a certificate with the name you want printed on it, the course,
          its hours, your grade and the date. It has its own public page, so anyone you show it to
          can check it is real.
        </p>
        <p className="mt-6">
          <Link
            href="/pricing"
            className="rounded-full border border-line px-5 py-2.5 hover:border-accent-3"
          >
            Quizzes, grades and certificates come with Pro
          </Link>
        </p>
      </section>
    </div>
  );
}
