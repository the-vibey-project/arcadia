// Every unknown address lands here: a mistyped link, a renamed lesson, an old bookmark. It
// points back into the catalog instead of a dead end. Static on purpose: no session, no
// request data, so it costs the Worker nothing beyond the render vinext already does.
import Link from 'next/link';
import { catalog, WING_LABEL } from '../lib/catalog';

const ACCENT = {
  faith_culture: 'text-faith',
  code_ai: 'text-code',
  bridge: 'text-bridge',
} as const;

const WINGS = ['faith_culture', 'code_ai', 'bridge'] as const;

export default function NotFound() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-20">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-faint">404</p>
      <h1 className="rise mt-3 font-display text-4xl leading-tight sm:text-5xl">
        This page isn’t here.
      </h1>
      <p className="mt-4 max-w-xl text-muted">
        The link may be mistyped, or the lesson may have moved. Every course is still on the home
        page, and the first chapter of each is free.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg hover:opacity-90"
      >
        Back to all courses
      </Link>
      <nav aria-label="Courses" className="mt-14 grid gap-8 sm:grid-cols-3">
        {WINGS.map((wing) => {
          const books = catalog.books.filter((b) => b.wing === wing && b.listed);
          if (books.length === 0) return null;
          return (
            <div key={wing}>
              <h2 className={`font-display text-lg ${ACCENT[wing]}`}>{WING_LABEL[wing]}</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {books.map((book) => (
                  <li key={book.slug}>
                    <Link href={`/courses/${book.slug}`} className="text-muted hover:text-ink">
                      {book.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>
    </section>
  );
}
