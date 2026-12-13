'use client';
// A Pro lesson. The page is prerendered locked, so search engines and guests see the lock and
// nothing of the lesson. In the browser of a signed-in learner it asks /api/lessons for the
// body, and plays it with the ordinary lesson player when the answer is 200.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { LessonBody } from '../lib/catalog-types';
import { openSignIn, useAccount } from './account';
import { LessonPlayer, type LessonPlayerProps } from './lesson-player';

type Shell = Omit<LessonPlayerProps, 'html' | 'slides' | 'practice' | 'runners'>;
type State = 'idle' | 'loading' | 'locked' | 'error' | { readonly body: LessonBody };

export function PremiumLesson(props: Shell) {
  const account = useAccount();
  const [state, setState] = useState<State>('idle');

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    let live = true;
    setState('loading');
    fetch(`/api/lessons/${props.lessonId}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!live) return;
        if (response.ok) setState({ body: await response.json<LessonBody>() });
        else setState(response.status === 401 || response.status === 402 ? 'locked' : 'error');
      })
      .catch(() => {
        if (live) setState('error');
      });
    return () => {
      live = false;
    };
  }, [account.status, props.lessonId]);

  if (typeof state === 'object') {
    const { body } = state;
    return (
      <LessonPlayer
        {...props}
        html={body.html}
        slides={body.slides}
        {...(body.practice ? { practice: body.practice } : {})}
        {...(body.runners ? { runners: body.runners } : {})}
      />
    );
  }
  return (
    <section className="rise max-w-xl rounded-3xl border border-line bg-surface p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">Pro lesson</p>
      <h2 className="mt-3 font-display text-2xl">This lesson opens with Pro.</h2>
      <p className="mt-3 text-muted">
        {state === 'loading'
          ? 'Checking your plan…'
          : state === 'error'
            ? 'The lesson could not be loaded. Please refresh the page.'
            : 'One plan opens every lesson in both wings, with slides, practice and narration. The first chapter of every course stays free.'}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/pricing"
          className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg hover:opacity-90"
        >
          See plans
        </Link>
        {account.status === 'guest' ? (
          <button
            type="button"
            onClick={openSignIn}
            className="rounded-full border border-line px-5 py-2.5 text-sm hover:border-accent-3"
          >
            I have Pro: sign in
          </button>
        ) : null}
        <Link
          href={props.mapHref}
          className="rounded-full border border-line px-5 py-2.5 text-sm hover:border-accent-3"
        >
          Back to the course map
        </Link>
      </div>
    </section>
  );
}
