import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LessonPlayer } from '../../../../../components/lesson-player';
import { PremiumLesson } from '../../../../../components/premium-lesson';
import { catalog, COURSE_KIND, findLesson, lessonHref } from '../../../../../lib/catalog';
import { loadLessonBody } from '../../../../../lib/lesson-body';
import { lessonJsonLd, lessonMeta } from '../../../../../lib/seo';
import { JsonLd } from '../../../../../components/json-ld';

interface Params {
  readonly params: Promise<{ book: string; chapter: string; lesson: string }>;
}

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.flatMap((book) =>
    book.chapters.flatMap((chapter) =>
      chapter.lessons.map((lesson) => ({
        book: book.slug,
        chapter: chapter.slug,
        lesson: lesson.slug,
      })),
    ),
  );
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await params;
  const found = findLesson(p.book, p.chapter, p.lesson);
  return found ? lessonMeta(found.book, found.chapter, found.lesson) : {};
}

export default async function LessonPage({ params }: Params) {
  const p = await params;
  const found = findLesson(p.book, p.chapter, p.lesson);
  if (!found) notFound();
  const { book, chapter, lesson, previous, next } = found;
  const kind = COURSE_KIND[book.wing];
  const body = lesson.free ? await loadLessonBody(lesson.id) : undefined;
  const mapHref = `/courses/${book.slug}`;
  const neighbour = (n: typeof previous) =>
    n
      ? { href: lessonHref(book.slug, n.chapter.slug, n.lesson.slug), title: n.lesson.title }
      : undefined;
  const prev = neighbour(previous);
  const nxt = neighbour(next);
  const player = {
    lessonId: lesson.id,
    excerpt: book.textRights === 'excerpt',
    mapHref,
    ...(lesson.audio ? { audio: lesson.audio } : {}),
    ...(prev ? { previous: prev } : {}),
  };

  return (
    <article className="mx-auto max-w-4xl px-6 pb-20">
      <JsonLd data={lessonJsonLd(book, chapter, lesson)} />
      <nav aria-label="Breadcrumb" className="pt-6 text-sm text-faint">
        <Link href={mapHref} className="hover:text-ink">
          {book.title}
        </Link>{' '}
        / {kind.chapter} {chapter.index + 1}: {chapter.title}
      </nav>
      <header className="rise mt-6 mb-10">
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">{lesson.title}</h1>
        <p className="mt-3 text-sm text-muted">
          {kind.lesson[0]?.toUpperCase()}
          {kind.lesson.slice(1)} {lesson.index + 1} of {chapter.lessons.length} · {lesson.minutes}{' '}
          min
        </p>
      </header>
      {body ? (
        <LessonPlayer
          {...player}
          html={body.html}
          slides={body.slides}
          {...(body.practice ? { practice: body.practice } : {})}
          {...(body.runners ? { runners: body.runners } : {})}
          {...(nxt?.href && next?.lesson.free ? { next: nxt } : {})}
        />
      ) : (
        // Locked when prerendered; opens in the browser for a Pro member.
        <PremiumLesson {...player} {...(nxt ? { next: nxt } : {})} />
      )}
    </article>
  );
}
