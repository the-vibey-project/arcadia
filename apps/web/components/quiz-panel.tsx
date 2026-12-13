'use client';
// A set of multiple-choice questions for a Pro learner, served by an endpoint: the final
// assessment (/api/assessment/<book>) and a quiz assignment (/api/assignments/<id>). It shows why
// the set is locked, when the next attempt opens, or the questions (no answers) to answer all at
// once. The server grades the signed set it served and answers with counts only, never which
// questions were right. A submission that does not get through (lib/quiz-submit.ts) keeps the
// answers on the page and says why; only a set the server refused as expired asks for a reload.
// Answers chosen so far are also kept on this device until the attempt counts, so a sign-in that
// leaves the page (Google, an email link) brings them back.
import { useEffect, useState, type ReactNode } from 'react';
import type { FinalResult, FinalView, QuizResult, QuizView } from '@arcadia/application';
import {
  SUBMIT_PROBLEM,
  answeredLabel,
  forgetDraft,
  loadDraft,
  saveDraft,
  submitOutcome,
  type SubmitProblem,
} from '../lib/quiz-submit';
import { openSignIn, useAccount } from './account';
import { habitChanged } from './habit-events';

const card = 'rise rounded-3xl border border-line bg-surface p-8';
const primary = 'rounded-full bg-accent-3 px-5 py-2.5 font-medium text-on-accent';
type Served = FinalView | QuizView;
type Load = Served | 'loading' | 'pro' | 'error';
type Locked = Extract<FinalView, { status: 'locked' }>;
type Scored = Extract<FinalResult | QuizResult, { status: 'scored' }>;

const servedIds = (view: Served): string[] =>
  ('items' in view ? view.items : 'questions' in view ? view.questions : []).map((q) => q.id);

const when = (at: string) =>
  new Date(at).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' });

export interface QuizPanelProps {
  /** GET serves the set (or why not); POST `{ token, answers }` scores it. */
  readonly endpoint: string;
  readonly copy: {
    /** Shown to a guest, above the sign-in button. */
    readonly signIn: string;
    /** Shown when the account has no Pro. */
    readonly pro: string;
    /** Shown when the set is not open yet (no bank in the bucket) or could not be loaded. */
    readonly unavailable: string;
  };
  /** What to say for a locked set; only the final assessment locks. */
  readonly locked?: (view: Locked) => ReactNode;
  /** Shown beneath, given a counter that changes after each attempt so it can reload. */
  readonly grade?: (refresh: number) => ReactNode;
}

export function QuizPanel({ endpoint, copy, locked, grade: gradeOf }: QuizPanelProps) {
  const account = useAccount();
  const [view, setView] = useState<Load>('loading');
  const [started, setStarted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Scored | 'expired' | 'sending' | null>(null);
  const [problem, setProblem] = useState<SubmitProblem | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    fetch(endpoint, { cache: 'no-store' })
      .then(async (r) => (r.status === 402 ? 'pro' : r.ok ? await r.json<Served>() : 'error'))
      .then(setView, () => {
        setView('error');
      });
  }, [account.status, endpoint, refresh]);

  // A set that is open again after a sign-in picks up the answers kept on this device.
  useEffect(() => {
    if (typeof view !== 'object' || view.status !== 'open') return;
    const kept = loadDraft(localStorage, endpoint, servedIds(view));
    if (Object.keys(kept).length === 0) return;
    setAnswers(kept);
    setStarted(true);
  }, [view, endpoint]);

  if (account.status === 'unknown') return null;
  if (account.status === 'guest') {
    return (
      <div className={card}>
        <p className="mb-6 text-muted">{copy.signIn}</p>
        <button type="button" onClick={openSignIn} className={primary}>
          Sign in
        </button>
      </div>
    );
  }
  if (view === 'loading') return <p className="text-muted">Loading…</p>;
  if (view === 'pro') {
    return (
      <div className="space-y-8">
        <div className={card}>
          <p className="mb-6 text-muted">{copy.pro}</p>
          <a href="/pricing" className={primary}>
            See plans
          </a>
        </div>
        {gradeOf?.(refresh)}
      </div>
    );
  }
  if (view === 'error' || view.status === 'not_found') {
    return <p className={`${card} text-muted`}>{copy.unavailable}</p>;
  }

  const grade = gradeOf?.(refresh);
  const questions = 'items' in view ? view.items : 'questions' in view ? view.questions : [];
  const scenario = 'scenario' in view ? view.scenario : undefined;
  const situation = scenario && <p className="mb-6 whitespace-pre-line">{scenario}</p>;
  let body;
  if (result && result !== 'sending') {
    body = (
      <div className={card} aria-live="polite">
        {result === 'expired' ? (
          <p className="text-muted">This attempt has expired; reload the page to start again.</p>
        ) : (
          <>
            <p className="font-display text-3xl">{result.score}%</p>
            <p className="mt-2 text-muted">
              Your best: {result.best}%. {result.correct} of {result.asked} right.
            </p>
          </>
        )}
      </div>
    );
  } else if (view.status === 'locked') {
    body = locked?.(view);
  } else if (view.status === 'wait') {
    body = (
      <div className={card}>
        <p className="mb-2 font-display text-2xl">Your best: {view.best}%</p>
        <p className="text-muted">Your next attempt opens {when(view.until)}.</p>
      </div>
    );
  } else if (!started) {
    body = (
      <div className={card}>
        {situation}
        <p className="mb-2 font-display text-2xl">{questions.length} questions</p>
        {view.best !== null && <p className="text-muted">Your best so far: {view.best}%.</p>}
        <p className="mb-6 mt-2 text-muted">
          Untimed. You can take it once every 24 hours; your best score counts.
        </p>
        <button
          type="button"
          onClick={() => {
            setStarted(true);
          }}
          className={primary}
        >
          Start
        </button>
      </div>
    );
  } else {
    const answered = questions.filter((item) => item.id in answers).length;
    const done = answered === questions.length;
    const submit = async () => {
      setResult('sending');
      setProblem(null);
      const outcome = await submitOutcome(() =>
        fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            token: view.token,
            answers: questions.map((i) => answers[i.id]),
          }),
        }),
      );
      if (outcome.kind === 'scored' || outcome.kind === 'wait' || outcome.kind === 'expired') {
        forgetDraft(localStorage, endpoint);
      }
      if (outcome.kind === 'scored' || outcome.kind === 'wait') {
        // Scored now, or recorded by an earlier send whose answer was lost: either way the
        // attempt counts. A wait reopens the set, whose wait view shows the best score.
        if (outcome.kind === 'scored') setResult(outcome.result);
        else {
          setResult(null);
          setStarted(false);
          setView('loading');
        }
        setRefresh((n) => n + 1);
        habitChanged();
      } else if (outcome.kind === 'expired') {
        setResult('expired');
      } else {
        setResult(null);
        setProblem(outcome.kind);
      }
    };
    body = (
      <form
        className={card}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {situation}
        <ol className="space-y-8">
          {questions.map((item, i) => (
            <li key={item.id}>
              <fieldset>
                <legend className="mb-3 font-medium">
                  {i + 1}. {item.prompt}
                </legend>
                {item.choices.map((choice, c) => (
                  <label key={choice} className="flex items-start gap-3 py-1">
                    <input
                      type="radio"
                      name={item.id}
                      checked={answers[item.id] === c}
                      onChange={() => {
                        setAnswers((a) => {
                          const next = { ...a, [item.id]: c };
                          saveDraft(localStorage, endpoint, next);
                          return next;
                        });
                      }}
                    />
                    <span>{choice}</span>
                  </label>
                ))}
              </fieldset>
            </li>
          ))}
        </ol>
        {problem && (
          <div role="alert" className="mt-8 text-muted">
            <p>{SUBMIT_PROBLEM[problem]}</p>
            {problem === 'sign-in' && (
              <button type="button" onClick={openSignIn} className={`${primary} mt-4`}>
                Sign in
              </button>
            )}
            {problem === 'pro' && (
              <a href="/pricing" className={`${primary} mt-4 inline-block`}>
                See plans
              </a>
            )}
          </div>
        )}
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={!done || result === 'sending'}
            className={`${primary} disabled:opacity-50`}
          >
            {result === 'sending' ? 'Scoring…' : 'Submit answers'}
          </button>
          <p className="text-muted" aria-live="polite">
            {answeredLabel(answered, questions.length)}
          </p>
        </div>
      </form>
    );
  }
  return (
    <div className="space-y-8">
      {body}
      {grade}
    </div>
  );
}
