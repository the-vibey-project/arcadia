import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MeetingMode } from '../../../../../components/meeting-mode';
import { catalog, findSession, groupHref } from '../../../../../lib/catalog';
import { groupMeta } from '../../../../../lib/seo';

interface Params {
  readonly params: Promise<{ book: string; session: string }>;
}

export const dynamicParams = false;
export function generateStaticParams() {
  return catalog.books.flatMap((b) =>
    (b.group?.sessions ?? []).map((s) => ({ book: b.slug, session: s.slug })),
  );
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await params;
  const found = findSession(p.book, p.session);
  return found ? groupMeta(found.book, found.session) : {};
}

export default async function SessionPage({ params }: Params) {
  const p = await params;
  const found = findSession(p.book, p.session);
  if (!found) notFound();
  const { book, session } = found;

  return (
    <div className="mx-auto max-w-5xl px-6 pb-20">
      <header className="pt-8">
        <p className="text-sm text-muted">
          <Link href={groupHref(book.slug)} className="hover:text-ink">
            {book.title} · Small groups
          </Link>
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight sm:text-5xl">
          <span className="text-faint">Session {session.number} · </span>
          {session.title}
        </h1>
        {session.text?.overview && (
          <p className="mt-4 max-w-[68ch] text-lg leading-relaxed text-muted">
            {session.text.overview}
          </p>
        )}
      </header>
      <div className="mt-10">
        <MeetingMode
          sessionNumber={session.number}
          agenda={session.agenda}
          {...(session.text ? { text: session.text } : {})}
        />
      </div>
      {session.text?.goDeeper && (
        <p className="mt-8 max-w-[68ch] text-sm text-muted">
          <strong className="text-ink">Go deeper.</strong> {session.text.goDeeper}
        </p>
      )}
    </div>
  );
}
