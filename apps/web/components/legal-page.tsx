// The shell every policy page shares: a heading, when it last changed, and the text in the
// lessons' own prose styles.
import type { ReactNode } from 'react';
import { LEGAL_UPDATED } from '../lib/legal';

export function LegalPage(props: {
  readonly kicker: string;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <article className="mx-auto max-w-3xl px-6 pb-24 pt-10">
      <header className="rise">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">
          {props.kicker}
        </p>
        <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">{props.title}</h1>
        <p className="mt-3 text-sm text-faint">Last updated {LEGAL_UPDATED}</p>
      </header>
      <div className="lesson-prose mt-10">{props.children}</div>
    </article>
  );
}
