'use client';
// The weekly challenge: up to 10 questions from the checks of lessons finished in the last 4
// weeks, one at a time, then the score and each answer. The questions arrive without answers
// (/api/challenge); the server grades the signed set it served. One scored attempt a week.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ChallengeResult, ChallengeView } from '@arcadia/application';
import { openSignIn, useAccount } from './account';
import { habitChanged } from './habit-events';

const ENDPOINT = '/api/challenge';
type Load = ChallengeView | 'loading' | 'error';

const card = 'rise rounded-3xl border border-line bg-surface p-8';
const primary = 'rounded-full bg-accent-3 px-5 py-2.5 font-medium text-on-accent';

export function ChallengePanel() {
  const account = useAccount();
  const [view, setView] = useState<Load>('loading');
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<ChallengeResult | 'sending' | null>(null);

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    fetch(ENDPOINT, { cache: 'no-store' })
      .then(async (r) => (r.ok ? await r.json<ChallengeView>() : 'error'))
      .then(setView, () => {
        setView('error');
      });
  }, [account.status]);

  if (account.status === 'unknown') return null;
  if (account.status === 'guest') {
    return (
      <div className={card}>
        <p className="mb-2 font-display text-2xl">Sign in to take the challenge</p>
        <p className="mb-6 text-muted">
          Each week, ten questions from the lessons you finished in the last four weeks.
        </p>
        <button type="button" onClick={openSignIn} className={primary}>
          Sign in
        </button>
      </div>
    );
  }
  if (view === 'loading') return <p className="text-muted">Finding this week’s questions…</p>;
  if (view === 'error') {
    return (
      <p role="alert" className={`${card} text-muted`}>
        The challenge could not be loaded. Try again in a moment.
      </p>
    );
  }
  if (view.status === 'too_few') {
    return (
      <div className={card}>
        <p className="mb-2 font-display text-2xl">Finish a few more lessons</p>
        <p className="mb-6 text-muted">
          The challenge draws on the lessons you finished in the last 4 weeks. You have {view.have}{' '}
          question{view.have === 1 ? '' : 's'} so far; it needs {view.need}.
        </p>
        <Link
          href="/"
          className="rounded-full border border-line px-5 py-2.5 hover:border-accent-3"
        >
          Find a lesson
        </Link>
      </div>
    );
  }
  if (view.status === 'taken') {
    return (
      <div className={card}>
        <p className="mb-2 font-display text-2xl">You scored {view.score}% this week</p>
        <p className="text-muted">Back next week for a new challenge.</p>
      </div>
    );
  }

  if (result && result !== 'sending') {
    if (result.status !== 'scored') {
      return (
        <div className={card}>
          <p className="mb-2 font-display text-2xl">
            {result.status === 'taken'
              ? `You scored ${String(result.score)}% this week`
              : 'This set has expired'}
          </p>
          <p className="text-muted">
            {result.status === 'taken'
              ? 'Back next week.'
              : 'Reload the page for this week’s challenge.'}
          </p>
        </div>
      );
    }
    return (
      <div className={card} aria-live="polite">
        <p className="mb-6 font-display text-3xl">{result.score}%</p>
        <ol className="space-y-5">
          {view.questions.map((q, i) => {
            const r = result.results[i];
            return (
              <li key={q.id}>
                <p className="font-medium">{q.prompt}</p>
                <p className={r?.correct ? 'text-accent-3' : 'text-muted'}>
                  {r?.correct ? 'Right: ' : 'The answer: '}
                  {q.choices[r?.answer ?? 0]}
                </p>
                <p className="text-sm text-muted">{r?.explain}</p>
              </li>
            );
          })}
        </ol>
        <p className="mt-6 text-muted">Back next week for a new challenge.</p>
      </div>
    );
  }

  const index = answers.length;
  const question = view.questions[index];
  const submit = async (all: number[]) => {
    setResult('sending');
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: view.token, answers: all }),
      });
      setResult(response.ok ? await response.json<ChallengeResult>() : { status: 'invalid' });
      habitChanged();
    } catch {
      setResult(null);
      setAnswers(all.slice(0, -1));
    }
  };
  if (!question || result === 'sending') return <p className="text-muted">Scoring…</p>;
  return (
    <div className={card}>
      <p className="mb-4 text-sm text-muted">
        Question {index + 1} of {view.questions.length}
      </p>
      <p className="mb-6 font-display text-2xl">{question.prompt}</p>
      <div className="grid gap-3">
        {question.choices.map((choice, c) => (
          <button
            key={choice}
            type="button"
            onClick={() => {
              const all = [...answers, c];
              setAnswers(all);
              if (all.length === view.questions.length) void submit(all);
            }}
            className="rounded-2xl border border-line px-5 py-3 text-left hover:border-accent-3"
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  );
}
