'use client';
// An editable code block with a Run button. Loaded lazily (React.lazy) by the pages that
// have runnable code, so the workers and Pyodide never weigh on pages that do not.
import { useId, useState } from 'react';
import type { RunnerLanguage } from './protocol';
import { LIMIT_SECONDS, runnerFor } from './runner-host';

interface Line {
  readonly kind: 'out' | 'err' | 'note';
  readonly text: string;
}

const LABEL: Record<RunnerLanguage, string> = { javascript: 'JavaScript', python: 'Python' };

export default function CodeRunner(props: {
  readonly language: RunnerLanguage;
  readonly code: string;
}) {
  const [code, setCode] = useState(props.code);
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [busy, setBusy] = useState(false);
  const id = useId();

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setLines([]);
    const add = (line: Line) => {
      setLines((all) => [...all, line]);
    };
    const outcome = await runnerFor(props.language).run(code, {
      onLoading: () => {
        add({ kind: 'note', text: 'Loading Python. The first run takes a few seconds.' });
      },
      onLine: (kind, text) => {
        add({ kind, text });
      },
    });
    if (outcome === 'timeout') {
      add({
        kind: 'err',
        text: `Stopped after ${String(LIMIT_SECONDS[props.language])} seconds. Is there a loop that never ends?`,
      });
    }
    setLines((all) =>
      outcome === 'ok' && all.every((l) => l.kind === 'note')
        ? [...all, { kind: 'note', text: 'Ran with no output.' }]
        : all,
    );
    setBusy(false);
  };

  return (
    <div className="not-prose my-8 overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
        <label htmlFor={`${id}-code`} className="text-xs uppercase tracking-[0.2em] text-faint">
          {LABEL[props.language]} · editable
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setCode(props.code);
              setLines([]);
            }}
            disabled={code === props.code}
            className="rounded-full px-3 py-1 text-sm text-muted hover:text-ink disabled:opacity-40"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              void run();
            }}
            disabled={busy}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            className="rounded-full bg-accent-2 px-4 py-1 text-sm font-semibold text-on-accent disabled:opacity-60"
          >
            {busy ? 'Running…' : 'Run'}
          </button>
        </div>
      </div>
      <textarea
        id={`${id}-code`}
        value={code}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={Math.min(18, code.split('\n').length + 1)}
        onChange={(e) => {
          setCode(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void run();
          }
        }}
        className="block w-full resize-y bg-transparent px-4 py-3 font-mono [font-variant-ligatures:none] text-sm leading-relaxed text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-3"
      />
      <pre
        role="log"
        aria-label="Output"
        className={`border-t border-line px-4 py-3 font-mono [font-variant-ligatures:none] text-sm whitespace-pre-wrap ${lines.length ? '' : 'sr-only'}`}
      >
        {lines.map((line, i) => (
          <span
            key={i}
            className={`block ${line.kind === 'err' ? 'text-accent-1' : line.kind === 'note' ? 'text-faint' : 'text-ink'}`}
          >
            {line.text}
          </span>
        ))}
      </pre>
    </div>
  );
}
