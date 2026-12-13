import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { catalog, findBook } from '../../../../lib/catalog';
import { groupMeta } from '../../../../lib/seo';

interface Params {
  readonly params: Promise<{ book: string }>;
}

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.filter((b) => b.group).map((b) => ({ book: b.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const book = findBook((await params).book);
  return book ? groupMeta(book) : {};
}

export default async function GroupPage({ params }: Params) {
  const book = findBook((await params).book);
  if (!book?.group) notFound();
  const { sessions } = book.group;

  return (
    <div className="mx-auto max-w-3xl px-6 pb-20">
      <header className="rise pt-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-1">
          Small-group mode
        </p>
        <h1 className="mt-3 font-display text-5xl leading-tight">
          Study <em>{book.title}</em> together
        </h1>
        <p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-muted">
          {sessions.length} meetings, each with a reading to finish beforehand and a plan for the
          time together. Meet every two weeks so there is time to try each week&apos;s action step
          before talking about it.
        </p>
      </header>

      <section
        aria-labelledby="leading"
        className="mt-10 rounded-3xl border border-line bg-surface p-6"
      >
        <h2 id="leading" className="font-display text-2xl">
          If you are leading
        </h2>
        <ul className="mt-4 space-y-2 text-muted">
          <li>
            Set the room up before people arrive, and tell them what to expect: lighting, noise,
            seating, how long you will meet.
          </li>
          <li>Treat a request for an adjustment as part of the group&apos;s work, not a favour.</li>
          <li>
            Protect the action step. If discussion runs long, move on anyway: the meeting plan keeps
            time for it.
          </li>
        </ul>
      </section>

      <ol className="mt-10 space-y-5">
        {sessions.map((s) => {
          const minutes = s.agenda.reduce((n, step) => n + step.minutes, 0);
          return (
            <li key={s.slug} className="rounded-3xl border border-line p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl">
                  <span className="text-faint">Session {s.number} · </span>
                  {s.title}
                </h2>
                <span className="text-sm text-muted">
                  {s.questionCount} questions · {minutes} minutes
                  {s.free ? ' · free' : ''}
                </span>
              </div>
              <p className="mt-4 text-xs uppercase tracking-[0.2em] text-faint">Before you meet</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {s.prepare.map((c) => (
                  <li key={c.href}>
                    <Link
                      href={c.href}
                      className="inline-block rounded-full border border-line px-3 py-1 text-sm hover:border-accent-3"
                    >
                      {c.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href={`/courses/${book.slug}/group/${s.slug}`}
                className="mt-5 inline-flex rounded-full bg-ink px-5 py-2 text-sm font-semibold text-bg"
              >
                Open meeting mode
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
