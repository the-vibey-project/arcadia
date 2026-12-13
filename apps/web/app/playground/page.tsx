import type { Metadata } from 'next';
import { Playground } from './playground';
import { NOINDEX } from '../../lib/seo';

export const metadata: Metadata = {
  title: 'Code playground',
  description: 'Run JavaScript and Python in your browser, with nothing to install.',
  // A tool page, not a course: kept out of search results until the Code & AI wing opens.
  ...NOINDEX,
};

export default function PlaygroundPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 pb-20">
      <header className="rise pt-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-2">Code & AI</p>
        <h1 className="mt-3 font-display text-5xl leading-tight">Code playground</h1>
        <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-muted">
          Edit the code and press Run, or Ctrl+Enter (⌘+Enter on a Mac). It runs in your browser:
          nothing is sent anywhere, and nothing needs installing.
        </p>
      </header>
      <Playground />
    </div>
  );
}
