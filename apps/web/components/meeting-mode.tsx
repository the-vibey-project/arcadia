'use client';
// Meeting mode: one screen a leader can put on a TV or keep on a laptop. It walks the agenda
// with a quiet timer. Quiet on purpose: no sound, no flashing, no countdown read aloud every
// second. A screen reader hears only when a step's time is up. When discussion runs over,
// the screen says so and offers the action step; it never moves on by itself.
import { useEffect, useState } from 'react';
import type { SessionText } from '../lib/catalog-types';

export interface MeetingModeProps {
  readonly sessionNumber: number;
  readonly agenda: readonly { readonly label: string; readonly minutes: number }[];
  readonly text?: SessionText;
}

const clock = (seconds: number) => {
  const s = Math.abs(Math.round(seconds));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
};

export function MeetingMode({ sessionNumber, agenda, text }: MeetingModeProps) {
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setElapsed((e) => e + 1);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [running]);

  const current = agenda[step];
  if (!current) return null;
  const budget = current.minutes * 60;
  const left = budget - elapsed;
  const over = left < 0;
  const isDiscussion = current.label === 'Discussion';
  const isAction = current.label.includes('action step');
  const go = (to: number) => {
    setStep(Math.max(0, Math.min(agenda.length - 1, to)));
    setElapsed(0);
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
      <ol aria-label="Meeting plan" className="space-y-1">
        {agenda.map((a, i) => (
          <li key={a.label}>
            <button
              type="button"
              aria-current={i === step ? 'step' : undefined}
              onClick={() => {
                go(i);
              }}
              className={`flex w-full justify-between rounded-2xl px-4 py-3 text-left transition ${
                i === step
                  ? 'bg-ink text-bg'
                  : i < step
                    ? 'text-faint'
                    : 'text-muted hover:bg-surface'
              }`}
            >
              <span>{a.label}</span>
              <span className="tabular-nums">{a.minutes}′</span>
            </button>
          </li>
        ))}
      </ol>

      <section aria-labelledby="now" className="rounded-3xl border border-line bg-surface p-8">
        <p className="text-xs uppercase tracking-[0.2em] text-faint">
          Step {step + 1} of {agenda.length}
        </p>
        <h2 id="now" className="mt-2 font-display text-4xl sm:text-5xl">
          {current.label}
        </h2>

        <div className="mt-6">
          <div
            className="h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Time used in this step"
            aria-valuemin={0}
            aria-valuemax={budget}
            aria-valuenow={Math.min(elapsed, budget)}
          >
            <div
              className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-1000 ${over ? 'bg-accent-1' : 'bg-accent-3'}`}
              style={{ width: `${String(Math.min(100, (100 * elapsed) / budget))}%` }}
            />
          </div>
          <p className="mt-3 font-display text-3xl tabular-nums">
            {over ? `${clock(left)} over` : `${clock(left)} left`}
          </p>
          <p aria-live="polite" className="mt-1 text-muted">
            {over && isDiscussion
              ? 'Discussion time is up. Move to the action step, even with questions left.'
              : over
                ? `Time for ${current.label.toLowerCase()} is up.`
                : ''}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setRunning((r) => !r);
            }}
            className="rounded-full bg-gradient-to-r from-accent-1 to-accent-3 px-6 py-3 font-semibold text-on-accent"
          >
            {running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start'}
          </button>
          <button
            type="button"
            onClick={() => {
              go(step + 1);
            }}
            disabled={step === agenda.length - 1}
            className="rounded-full border border-line px-5 py-3 disabled:opacity-40"
          >
            Next step
          </button>
          <button
            type="button"
            onClick={() => {
              setElapsed(0);
            }}
            className="rounded-full border border-line px-5 py-3"
          >
            Restart this step
          </button>
        </div>

        <div className="mt-8 border-t border-line pt-6 text-lg leading-relaxed">
          {isDiscussion &&
            (text ? (
              <ol className="list-decimal space-y-4 pl-6">
                {text.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ol>
            ) : (
              <p className="text-muted">
                Use the questions for Session {sessionNumber} in the book&apos;s discussion guide.
                Start with what the reading said, then what it means for you.
              </p>
            ))}
          {isAction && (
            <p className={text ? '' : 'text-muted'}>
              {text?.thisWeek ||
                `Agree on Session ${String(sessionNumber)}'s action step from the guide, write it down, and decide when you will report back.`}
            </p>
          )}
          {!isDiscussion && !isAction && (
            <p className="text-muted">
              {step === 0
                ? 'Say how long you will meet and what happens next. Check the room works for everyone.'
                : step === 1
                  ? 'Each person names one thing from the reading that stuck, in a sentence or two.'
                  : 'Name the date of the next meeting and its reading. End on time.'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
