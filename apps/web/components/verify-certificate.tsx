'use client';
// A certificate as anyone with its link sees it, read from /api/verify/<id> in the browser.
import { useEffect, useState } from 'react';
import type { PublicCertificate } from '@arcadia/application';

export function VerifyCertificate({ id }: { id: string }) {
  const [found, setFound] = useState<PublicCertificate | 'loading' | 'missing'>('loading');

  useEffect(() => {
    fetch(`/api/verify/${encodeURIComponent(id)}`)
      .then(async (r) => (r.ok ? await r.json<PublicCertificate>() : 'missing'))
      .then(setFound, () => {
        setFound('missing');
      });
  }, [id]);

  if (found === 'loading') return <p className="text-muted">Checking…</p>;
  if (found === 'missing') {
    return (
      <p className="rounded-3xl border border-line bg-surface p-8 text-muted">
        No certificate with this id.
      </p>
    );
  }
  return (
    <article className="rise rounded-3xl border border-line bg-surface p-8">
      <p className="text-sm text-muted">This certifies that</p>
      <p className="mt-2 font-display text-4xl">{found.name}</p>
      <p className="mt-1 text-sm text-muted">Name as given by the learner.</p>
      <p className="mt-6 text-sm text-muted">completed the course</p>
      <p className="mt-2 font-display text-3xl italic">{found.title}</p>
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {found.credits !== null && (
          <>
            <dt className="text-muted">Credits</dt>
            <dd>{found.credits}</dd>
          </>
        )}
        <dt className="text-muted">Hours</dt>
        <dd>{found.hours}</dd>
        <dt className="text-muted">Grade</dt>
        <dd>
          {found.letter} ({found.percent}%)
        </dd>
        <dt className="text-muted">Issued</dt>
        <dd>{new Date(found.issuedAt).toLocaleDateString('en-GB', { dateStyle: 'long' })}</dd>
      </dl>
    </article>
  );
}
