'use client';
// Practice: a summary in the course's own words, then quick checks answerable from it.
// Retrieval practice (the testing effect) is one of the most robust findings in learning
// research, but only with feedback: a learner who answers and is never told why remembers
// the wrong answer as well as the right one. So every answer reveals the right choice and
// its reason at once. The page never holds the answers: /api/practice/check grades each one,
// and keeps a signed-in learner's first try.
import { useId, useState } from 'react';
import type { Practice, QuickCheckPrompt } from '../lib/catalog-types';
import { select, submit, type CheckState, type Verdict } from '../lib/practice-state';

const REFUSED: Record<number, string> = {
  401: 'Sign in to check your answers here.',
  402: 'Checking answers in this lesson needs Pro.',
};

async function grade(lessonId: string, index: number, choice: number): Promise<CheckState> {
  try {
    const response = await fetch('/api/practice/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lessonId, index, choice }),
    });
    if (response.ok) {
      return { selected: choice, chosen: choice, verdict: await response.json<Verdict>() };
    }
    // Unlocked again, the choice still selected: the learner has been told nothing yet.
    const error = REFUSED[response.status] ?? "Couldn't check that answer. Try again.";
    return { selected: choice, error };
  } catch {
    return { selected: choice, error: "Couldn't check that answer. Try again." };
  }
}

export function PracticePanel(props: { readonly lessonId: string; readonly practice: Practice }) {
  const { lessonId, practice } = props;
  const empty = (): readonly CheckState[] => practice.checks.map(() => ({}));
  const [states, setStates] = useState(empty);
  const answered = states.filter((s) => s.verdict).length;
  const right = states.filter((s) => s.verdict?.correct).length;
  const set = (i: number, state: CheckState) => {
    setStates((all) => all.map((s, j) => (j === i ? state : s)));
  };
  const send = (i: number) => {
    const sent = submit(states[i] ?? {});
    set(i, sent.state);
    if (sent.choice === undefined) return;
    void grade(lessonId, i, sent.choice).then((state) => {
      set(i, state);
    });
  };

  return (
    <div className="max-w-[68ch] space-y-6">
      {practice.draft && (
        <p className="rounded-2xl border border-dashed border-accent-1 px-5 py-3 text-sm text-muted">
          Draft for review. This practice is not published until it is marked reviewed.
        </p>
      )}
      <section aria-labelledby="practice-summary" className="rounded-3xl bg-surface-2 p-6">
        <h2 id="practice-summary" className="mb-2 text-xs uppercase tracking-[0.2em] text-faint">
          In short
        </h2>
        <p className="text-lg leading-relaxed">{practice.summary}</p>
      </section>

      {practice.checks.map((check, i) => (
        <Check
          key={check.prompt}
          check={check}
          number={i + 1}
          state={states[i] ?? {}}
          onSelect={(choice) => {
            set(i, select(states[i] ?? {}, choice));
          }}
          onCheck={() => {
            send(i);
          }}
        />
      ))}

      {answered === practice.checks.length && (
        <div className="flex flex-wrap items-center gap-4 rounded-3xl border border-line p-6">
          <p className="font-display text-xl">
            {right} of {practice.checks.length} right.
          </p>
          <button
            type="button"
            onClick={() => {
              setStates(empty());
            }}
            className="rounded-full border border-line px-4 py-2 text-sm hover:border-accent-3"
          >
            Practise again
          </button>
        </div>
      )}
    </div>
  );
}

function Check(props: {
  readonly check: QuickCheckPrompt;
  readonly number: number;
  readonly state: CheckState;
  readonly onSelect: (choice: number) => void;
  readonly onCheck: () => void;
}) {
  const { check, number, state, onSelect, onCheck } = props;
  const { selected, chosen, verdict } = state;
  const name = useId();
  // One try: the first answer checked locks the question and shows the right choice and its
  // reason. It keeps the score honest; more tries would turn a check into trial and error.
  // Selecting is not answering (arrow keys move a radio group's selection): only Check sends.
  const locked = chosen !== undefined;
  const correct = verdict?.correct === true;

  return (
    <div className="rounded-3xl border border-line bg-surface p-6">
      <fieldset aria-busy={state.pending === true}>
        <legend className="mb-4 font-display text-xl leading-snug">
          <span className="sr-only">Question {number}: </span>
          {check.prompt}
        </legend>
        <div className="grid gap-2">
          {check.choices.map((choice, i) => {
            const isAnswer = verdict !== undefined && i === verdict.answer;
            const isWrongPick = verdict !== undefined && i === chosen && !correct;
            return (
              <label
                key={choice}
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-3 ${
                  isAnswer
                    ? 'border-accent-2 bg-accent-2/10'
                    : isWrongPick
                      ? 'border-accent-1 bg-accent-1/10'
                      : 'border-line hover:border-accent-3'
                } ${locked ? 'cursor-default' : ''}`}
              >
                <input
                  type="radio"
                  name={name}
                  value={i}
                  checked={selected === i}
                  disabled={locked}
                  onChange={() => {
                    onSelect(i);
                  }}
                  className="mt-1.5 accent-[var(--accent-3)]"
                />
                <span>{choice}</span>
                {isAnswer && <span className="ml-auto text-sm text-accent-2">Answer</span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      {!verdict && (
        <button
          type="button"
          disabled={selected === undefined || locked}
          onClick={onCheck}
          className="mt-4 rounded-full border border-line px-4 py-2 text-sm hover:border-accent-3 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Check
        </button>
      )}
      <p aria-live="polite" className="mt-4 text-muted">
        {verdict && (
          <>
            <strong className="text-ink">{correct ? 'Right. ' : 'Not quite. '}</strong>
            {verdict.explain}
          </>
        )}
        {state.pending && 'Checking…'}
        {state.error}
      </p>
    </div>
  );
}
