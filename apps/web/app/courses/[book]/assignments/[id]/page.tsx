// A quiz assignment's page: prerendered with its title and hours only. Its questions arrive in
// the browser for a signed-in Pro learner (QuizPanel).
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { QuizPanel } from '../../../../../components/quiz-panel';
import { catalog, findAssignment } from '../../../../../lib/catalog';
import { NOINDEX } from '../../../../../lib/seo';

interface Params {
  readonly params: Promise<{ book: string; id: string }>;
}

const QUIZ_COPY = {
  signIn: 'Sign in to take this quiz.',
  pro: 'Quizzes are part of Pro.',
  unavailable: 'This quiz is not open yet. Please check back soon.',
};

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.flatMap((b) => b.assignments.map((a) => ({ book: b.slug, id: a.slug })));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { book, id } = await params;
  const found = findAssignment(book, id);
  return found ? { title: `${found.assignment.title} · ${found.book.title}`, ...NOINDEX } : NOINDEX;
}

export default async function AssignmentPage({ params }: Params) {
  const { book, id } = await params;
  const found = findAssignment(book, id);
  if (!found) notFound();
  const { assignment } = found;
  const mapHref = `/courses/${found.book.slug}`;
  return (
    <div className="mx-auto max-w-3xl px-6 pb-20">
      <header className="rise pt-8">
        <Link href={mapHref} className="text-sm text-muted hover:text-ink">
          {found.book.title}
        </Link>
        <h1 className="mt-3 font-display text-5xl leading-tight">{assignment.title}</h1>
        <p className="mt-4 text-muted">
          Quiz · about {assignment.hours} hour{assignment.hours === 1 ? '' : 's'}
          {assignment.week === undefined ? '' : ` · week ${String(assignment.week)}`}
        </p>
      </header>
      <div className="mt-10">
        <div className="space-y-8">
          <QuizPanel endpoint={`/api/assignments/${assignment.id}`} copy={QUIZ_COPY} />
          <Link href={mapHref} className="inline-block text-sm text-muted hover:text-ink">
            ← Back to the course map
          </Link>
        </div>
      </div>
    </div>
  );
}
