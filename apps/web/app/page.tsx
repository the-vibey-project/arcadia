import Link from 'next/link';
import { catalog, COURSE_KIND, freeOffer, lessonHref, WING_LABEL } from '../lib/catalog';
import type { SiteBook } from '../lib/catalog-types';
import { siteJsonLd, staticMeta } from '../lib/seo';
import { JsonLd } from '../components/json-ld';

export const metadata = staticMeta('/');

// Courses still in production are listed so the two wings read as a real catalog. Each
// becomes a live card as soon as its import lands in content/generated.
const COMING: readonly {
  readonly title: string;
  readonly wing: 'faith_culture' | 'code_ai' | 'bridge';
  readonly note: string;
}[] = [];

const ACCENT = {
  faith_culture: 'text-faith',
  code_ai: 'text-code',
  bridge: 'text-bridge',
} as const;

function CourseCard({ book }: { readonly book: SiteBook }) {
  const first = book.chapters[0];
  const firstLesson = first?.lessons[0];
  const kind = COURSE_KIND[book.wing];
  const offer = freeOffer(book);
  return (
    <article className="rise group relative flex flex-col rounded-3xl border border-line bg-surface p-6 transition hover:-translate-y-1 hover:border-faith">
      <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${ACCENT[book.wing]}`}>
        {kind.label}
      </p>
      <h3 className="mt-3 font-display text-2xl leading-tight">
        <Link href={`/courses/${book.slug}`} className="after:absolute after:inset-0">
          {book.title}
        </Link>
      </h3>
      <p className="mt-2 text-sm text-muted">
        {book.chapters.length} {kind.chapters} · {book.lessonCount} {kind.lessons} · {offer.note}
      </p>
      {first && firstLesson && (
        <Link
          href={lessonHref(book.slug, first.slug, firstLesson.slug)}
          className="relative z-10 mt-6 inline-flex w-fit rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg hover:opacity-90"
        >
          {offer.start}
        </Link>
      )}
    </article>
  );
}

function Wing({
  wing,
  blurb,
}: {
  readonly wing: 'faith_culture' | 'code_ai' | 'bridge';
  readonly blurb: string;
}) {
  const live = catalog.books.filter((b) => b.wing === wing && b.listed);
  const coming = COMING.filter((c) => c.wing === wing && !live.some((b) => b.title === c.title));
  return (
    <section aria-labelledby={`wing-${wing}`} className="mt-16">
      <h2 id={`wing-${wing}`} className={`font-display text-3xl ${ACCENT[wing]}`}>
        {WING_LABEL[wing]}
      </h2>
      <p className="mt-2 max-w-2xl text-muted">{blurb}</p>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((book) => (
          <CourseCard key={book.slug} book={book} />
        ))}
        {coming.map((c) => (
          <article
            key={c.title}
            className="flex flex-col rounded-3xl border border-dashed border-line p-6"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-faint">
              {c.note} · in production
            </p>
            <h3 className="mt-3 font-display text-2xl leading-tight text-muted">{c.title}</h3>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-6 pb-16">
      <JsonLd data={siteJsonLd()} />
      <section className="rise pt-10 sm:pt-20">
        <p className="text-sm font-semibold uppercase tracking-[0.22em] text-muted">
          Faith &amp; Culture · Code &amp; AI
        </p>
        <h1 className="mt-5 max-w-4xl font-display text-5xl leading-[1.05] tracking-tight sm:text-7xl">
          Learn from the books <span className="glow-text">and the code.</span>
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-muted">
          Five-minute lessons drawn from books and software. Read them, flip through
          the slides, or listen to the narration, and watch your trail light up as you go.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="#courses"
            className="rounded-full bg-gradient-to-r from-faith to-bridge px-6 py-3 font-semibold text-on-accent"
          >
            Browse courses
          </Link>
          <span className="self-center text-sm text-faint">
            No account needed for free chapters.
          </span>
        </div>
      </section>
      <div id="courses">
        <Wing
          wing="faith_culture"
          blurb="Book studies on theology, apologetics and life, each one a winding map of short lessons."
        />
        <Wing
          wing="bridge"
          blurb="Where the two wings meet: one hundred short essays on faith, autism, science and software, every one free to read."
        />
        <Wing
          wing="code_ai"
          blurb="Build-alongs from real projects: publishing pipelines and AI agent orchestration, with code you run."
        />
      </div>
    </div>
  );
}
