// A course's final assessment and grade: prerendered with the book's title only. The items,
// the grade and the certificate arrive in the browser for a signed-in Pro learner.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FinalAssessment } from '../../../../components/final-assessment';
import { catalog, findBook } from '../../../../lib/catalog';
import { NOINDEX } from '../../../../lib/seo';

interface Params {
  readonly params: Promise<{ book: string }>;
}

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.filter((b) => b.course).map((b) => ({ book: b.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const book = findBook((await params).book);
  return book ? { title: `Final assessment · ${book.title}`, ...NOINDEX } : NOINDEX;
}

export default async function AssessmentPage({ params }: Params) {
  const book = findBook((await params).book);
  if (!book?.course) notFound();
  return (
    <div className="mx-auto max-w-3xl px-6 pb-20">
      <header className="rise pt-8">
        <Link href={`/courses/${book.slug}`} className="text-sm text-muted hover:text-ink">
          {book.title}
        </Link>
        <h1 className="mt-3 font-display text-5xl leading-tight">Final assessment and grade</h1>
        <p className="mt-4 text-muted">
          About {book.course.hours} hours of coursework
          {book.course.credits === undefined ? '' : ` · ${String(book.course.credits)} credits`}
        </p>
      </header>
      <div className="mt-10">
        <FinalAssessment book={book.slug} />
      </div>
    </div>
  );
}
