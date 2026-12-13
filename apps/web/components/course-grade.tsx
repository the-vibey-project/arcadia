'use client';
// A Pro learner's course grade, each part, what is still missing, and their certificate:
// claimed here with the name to print once the grade passes, then linked and downloadable.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CourseGradeView, IssueResult, PublicCertificate } from '@arcadia/application';
import type { GradeGap } from '@arcadia/domain';
import { useAccount } from './account';
import { habitChanged } from './habit-events';

const GAP: Record<GradeGap, string> = {
  lessons: 'Finish every lesson.',
  assignments_unsubmitted: 'Take every assignment quiz.',
  final: 'Take the final assessment.',
  challenges: 'Take at least 3 weekly challenges that draw on this course.',
};

const PART: { key: keyof CourseGradeView['parts']; label: string; weight: number }[] = [
  { key: 'assignments', label: 'Assignments', weight: 45 },
  { key: 'final', label: 'Final assessment', weight: 30 },
  { key: 'challenges', label: 'Weekly challenges', weight: 15 },
  { key: 'checks', label: 'Quick checks', weight: 10 },
];

const card = 'rounded-3xl border border-line bg-surface p-8';
const primary = 'rounded-full bg-accent-3 px-5 py-2.5 font-medium text-on-accent';

async function download(c: PublicCertificate) {
  const { drawCertificate } = await import('./certificate-canvas');
  const canvas = document.createElement('canvas');
  drawCertificate(canvas, c, window.location.origin);
  const link = document.createElement('a');
  link.download = `certificate-${c.id}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function CertificateLinks({ certificate }: { certificate: PublicCertificate }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-4">
      <Link href={`/verify/${certificate.id}`} className={primary}>
        Your certificate
      </Link>
      <button
        type="button"
        onClick={() => void download(certificate)}
        className="rounded-full border border-line px-5 py-2.5 hover:border-accent-3"
      >
        Download certificate
      </button>
    </div>
  );
}

type Load = CourseGradeView | { lapsed: PublicCertificate } | 'loading' | 'locked' | 'error';

/** A 402 still carries the certificate a learner claimed before their Pro lapsed. */
async function load(r: Response): Promise<Load> {
  if (r.status === 402) {
    const { certificate } = await r.json<{ certificate?: PublicCertificate | null }>();
    return certificate ? { lapsed: certificate } : 'locked';
  }
  return r.ok ? await r.json<CourseGradeView>() : 'error';
}

export function CourseGrade({ book, refresh }: { book: string; refresh: number }) {
  const account = useAccount();
  const [view, setView] = useState<Load>('loading');
  const [name, setName] = useState('');
  const [claim, setClaim] = useState<string | null>(null);

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    setName((n) => n || account.user.name);
    fetch(`/api/grade/${book}`, { cache: 'no-store' })
      .then(load)
      .then(setView, () => {
        setView('error');
      });
  }, [account, book, refresh]);

  if (account.status !== 'signed-in' || view === 'loading' || view === 'locked') return null;
  if (view === 'error') return <p className="text-muted">Your grade could not be loaded.</p>;
  if ('lapsed' in view) {
    return (
      <section aria-labelledby="certificate-heading" className={card}>
        <h2 id="certificate-heading" className="font-display text-3xl">
          Your certificate
        </h2>
        <p className="mt-3 text-muted">It stays yours, with or without Pro.</p>
        <CertificateLinks certificate={view.lapsed} />
      </section>
    );
  }

  const submit = async () => {
    setClaim('Claiming…');
    const response = await fetch(`/api/certificate/${book}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const result = await response.json<IssueResult>();
    if (result.status === 'issued') {
      setView({ ...view, certificate: result.certificate });
      setClaim(null);
      habitChanged();
    } else {
      setClaim(result.status === 'bad_name' ? 'Use 1 to 80 letters, without < or >.' : 'Not yet.');
    }
  };

  const { grade, parts, certificate } = view;
  return (
    <section aria-labelledby="grade-heading" className={card}>
      <h2 id="grade-heading" className="font-display text-3xl">
        Your grade: {grade.percent}% ({grade.letter})
      </h2>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {PART.map((p) => (
          <div key={p.key} className="contents">
            <dt className="text-muted">
              {p.label} ({p.weight}%)
            </dt>
            <dd>
              {parts[p.key] === null ? '—' : `${String(Math.round(parts[p.key] as number))}%`}
            </dd>
          </div>
        ))}
      </dl>
      {grade.gaps.length > 0 && (
        <ul className="mt-5 list-disc pl-5 text-muted">
          {grade.gaps.map((gap) => (
            <li key={gap}>{GAP[gap]}</li>
          ))}
        </ul>
      )}
      {certificate ? (
        <CertificateLinks certificate={certificate} />
      ) : grade.passed ? (
        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="certificate-name" className="block font-medium">
            You passed. The name to print on your certificate:
          </label>
          <div className="mt-3 flex flex-wrap gap-3">
            <input
              id="certificate-name"
              value={name}
              maxLength={80}
              onChange={(e) => {
                setName(e.target.value);
              }}
              className="min-w-64 flex-1 rounded-2xl border border-line bg-paper px-4 py-2.5"
            />
            <button type="submit" className={primary}>
              Claim certificate
            </button>
          </div>
          <p className="mt-2 text-sm text-muted">
            Anyone with the certificate’s link sees this name, the course, its hours, your grade and
            the date.
          </p>
          <p className="mt-1 text-sm text-muted">
            Your certificate keeps this name and today’s grade; neither can be changed once you
            claim it.
          </p>
          {claim && <p className="mt-2 text-sm">{claim}</p>}
        </form>
      ) : null}
    </section>
  );
}
