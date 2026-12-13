import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CourseMap, type MapChapter } from '../../../components/course-map';
import { assignmentHref } from '../../../lib/assignment-view';
import {
  catalog,
  COURSE_KIND,
  findBook,
  freeOffer,
  groupHref,
  lessonHref,
  WING_LABEL,
} from '../../../lib/catalog';
import { courseJsonLd, courseMeta } from '../../../lib/seo';
import { JsonLd } from '../../../components/json-ld';

interface Params {
  readonly params: Promise<{ book: string }>;
}

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.map((b) => ({ book: b.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const book = findBook((await params).book);
  return book ? courseMeta(book) : {};
}

export default async function CoursePage({ params }: Params) {
  const book = findBook((await params).book);
  if (!book) notFound();
  const chapters: MapChapter[] = book.chapters.map((c) => {
    const first = c.lessons[0];
    return {
      slug: c.slug,
      title: c.title,
      free: c.free,
      href: first ? lessonHref(book.slug, c.slug, first.slug) : `/courses/${book.slug}`,
      lessonIds: c.lessons.map((l) => l.id),
      minutes: c.lessons.reduce((n, l) => n + l.minutes, 0),
      hasAudio: c.lessons.some((l) => l.audio !== undefined),
    };
  });
  const start = chapters.find((c) => c.free);

  return (
    <div className="mx-auto max-w-3xl px-6 pb-20">
      <JsonLd data={courseJsonLd(book)} />
      <header className="rise pt-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-faith">
          {WING_LABEL[book.wing]} · {COURSE_KIND[book.wing].label}
        </p>
        <h1 className="mt-3 font-display text-5xl leading-tight">{book.title}</h1>
        <p className="mt-4 text-muted">
          {book.chapters.length} {COURSE_KIND[book.wing].chapters} · {book.lessonCount}{' '}
          {COURSE_KIND[book.wing].lessons} · about {Math.round(book.minutes / 60) || 1} hour
          {Math.round(book.minutes / 60) > 1 ? 's' : ''} of reading
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {start && (
            <Link
              href={start.href}
              className="inline-flex rounded-full bg-gradient-to-r from-faith to-bridge px-6 py-3 font-semibold text-on-accent"
            >
              {freeOffer(book).start}
            </Link>
          )}
          {book.group && (
            <Link
              href={groupHref(book.slug)}
              className="inline-flex rounded-full border border-line px-6 py-3 font-semibold hover:border-bridge"
            >
              Study it as a group
            </Link>
          )}
        </div>
      </header>
      <section aria-label="Course map" className="mt-12">
        <CourseMap chapters={chapters} units={COURSE_KIND[book.wing]} />
      </section>
      {book.assignments.length > 0 && (
        <section aria-labelledby="assignments-heading" className="mt-14">
          <h2 id="assignments-heading" className="font-display text-3xl">
            Assignments
          </h2>
          <ul className="mt-5 space-y-3">
            {book.assignments.map((a) => (
              <li key={a.id}>
                <Link
                  href={assignmentHref(a.id)}
                  className="flex items-baseline justify-between gap-4 rounded-2xl border border-line bg-surface p-5 hover:border-bridge"
                >
                  <span className="font-display text-xl">{a.title}</span>
                  <span className="shrink-0 text-sm text-faint">
                    {a.week === undefined ? '' : `Week ${String(a.week)} · `}
                    Quiz · {a.hours} h · Pro
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {book.course && (
            <div className="mt-5 flex flex-wrap gap-3">
              {book.syllabus && (
                <Link
                  href={`/courses/${book.slug}/syllabus`}
                  className="inline-block rounded-full border border-line px-5 py-2.5 hover:border-bridge"
                >
                  Syllabus and grading
                </Link>
              )}
              <Link
                href={`/courses/${book.slug}/assessment`}
                className="inline-block rounded-full border border-line px-5 py-2.5 hover:border-bridge"
              >
                Final assessment and grade
              </Link>
            </div>
          )}
        </section>
      )}
      {book.allFree && (
        // A free track is read by choice, not in order: every title, theme by theme.
        <section aria-labelledby="index-heading" className="mt-14">
          <h2 id="index-heading" className="font-display text-3xl">
            Every {COURSE_KIND[book.wing].lesson}
          </h2>
          <div className="mt-5 space-y-3">
            {book.chapters.map((c) => (
              <details key={c.slug} className="rounded-2xl border border-line bg-surface p-5">
                <summary className="cursor-pointer font-display text-xl">
                  {c.title}{' '}
                  <span className="font-sans text-sm text-faint">({c.lessons.length})</span>
                </summary>
                <ul className="mt-4 space-y-2">
                  {c.lessons.map((l) => (
                    <li key={l.slug}>
                      <Link
                        href={lessonHref(book.slug, c.slug, l.slug)}
                        className="text-muted underline-offset-4 hover:text-ink hover:underline"
                      >
                        {l.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
