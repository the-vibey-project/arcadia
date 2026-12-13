import Link from 'next/link';
import type { SiteCategory } from '@arcadia/domain';
import {
  ACCENT_TEXT,
  catalog,
  categories,
  categoryOf,
  freeOffer,
  lessonHref,
} from '../lib/catalog';
import type { SiteBook } from '../lib/catalog-types';
import { SITE } from '../lib/site';
import { siteJsonLd, staticMeta } from '../lib/seo';
import { JsonLd } from '../components/json-ld';

export const metadata = staticMeta('/');

function CourseCard({ book }: { readonly book: SiteBook }) {
  const first = book.chapters[0];
  const firstLesson = first?.lessons[0];
  const category = categoryOf(book);
  const kind = category.kind;
  const offer = freeOffer(book);
  return (
    <article className="rise group relative flex flex-col rounded-3xl border border-line bg-surface p-6 transition hover:-translate-y-1 hover:border-accent-1">
      <p
        className={`text-xs font-semibold uppercase tracking-[0.18em] ${ACCENT_TEXT[category.accent]}`}
      >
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

/** One shelf of the home page: a category and its listed courses. Empty shelves are left out. */
function Shelf({ category }: { readonly category: SiteCategory }) {
  const live = catalog.books.filter((b) => b.category === category.id && b.listed);
  if (live.length === 0) return null;
  return (
    <section aria-labelledby={`shelf-${category.id}`} className="mt-16">
      <h2
        id={`shelf-${category.id}`}
        className={`font-display text-3xl ${ACCENT_TEXT[category.accent]}`}
      >
        {category.label}
      </h2>
      <p className="mt-2 max-w-2xl text-muted">{category.blurb}</p>
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((book) => (
          <CourseCard key={book.slug} book={book} />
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
          {categories.length > 1 ? categories.map((c) => c.label).join(' · ') : SITE.name}
        </p>
        <h1 className="mt-5 max-w-4xl font-display text-5xl leading-[1.05] tracking-tight sm:text-7xl">
          {SITE.tagline}
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-muted">{SITE.description}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="#courses"
            className="rounded-full bg-gradient-to-r from-accent-1 to-accent-3 px-6 py-3 font-semibold text-on-accent"
          >
            Browse courses
          </Link>
          <span className="self-center text-sm text-faint">
            No account needed for free chapters.
          </span>
        </div>
      </section>
      <div id="courses">
        {categories.map((category) => (
          <Shelf key={category.id} category={category} />
        ))}
      </div>
    </div>
  );
}
