'use client';
// The lesson player: the same lesson as Read, Slides and (when a narration sample exists)
// Listen, plus Practice where reviewed quick checks exist. Offering the same material in
// several channels lets the learner choose, and each tab stays short.
import Link from 'next/link';
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { RUNNER_MARK, type Practice, type Runner, type Slide } from '../lib/catalog-types';
import { PracticePanel } from './practice-panel';
import { useProgress } from './progress';
import { openSignIn, useAccount } from './account';

// The runner (and the workers it starts) loads only on lessons that have runnable code.
const CodeRunner = lazy(() => import('./runner/code-runner'));

interface Neighbour {
  readonly href: string;
  readonly title: string;
}

export interface LessonPlayerProps {
  readonly lessonId: string;
  readonly html: string;
  readonly slides: readonly Slide[];
  readonly excerpt: boolean;
  readonly audio?: { readonly src: string; readonly seconds: number };
  readonly practice?: Practice;
  readonly runners?: readonly Runner[];
  readonly previous?: Neighbour;
  readonly next?: Neighbour;
  readonly mapHref: string;
}

type Tab = 'read' | 'slides' | 'listen' | 'practice';

export function LessonPlayer(props: LessonPlayerProps) {
  const tabs: { id: Tab; label: string }[] = [
    { id: 'read', label: 'Read' },
    ...(props.slides.length > 0 ? [{ id: 'slides' as const, label: 'Slides' }] : []),
    ...(props.audio ? [{ id: 'listen' as const, label: 'Listen' }] : []),
    ...(props.practice ? [{ id: 'practice' as const, label: 'Practice' }] : []),
  ];
  const [tab, setTab] = useState<Tab>('read');
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  // Arrow keys move between tabs, as the WAI-ARIA tabs pattern expects.
  const onKey = (event: React.KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const target = (index + step + tabs.length) % tabs.length;
    setTab((tabs[target] as { id: Tab }).id);
    refs.current[target]?.focus();
  };

  return (
    <div>
      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Lesson format"
          className="mb-8 inline-flex gap-1 rounded-full border border-line bg-surface p-1"
        >
          {tabs.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              id={`${base}-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${base}-${t.id}-panel`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => {
                setTab(t.id);
              }}
              onKeyDown={(e) => {
                onKey(e, i);
              }}
              className={`rounded-full px-5 py-2 text-sm font-medium transition ${
                tab === t.id ? 'bg-ink text-bg' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div
        role="tabpanel"
        id={`${base}-${tab}-panel`}
        aria-labelledby={`${base}-${tab}`}
        className="rise"
        key={tab}
      >
        {tab === 'read' && (
          <>
            <LessonBody html={props.html} runners={props.runners ?? []} />
            {props.excerpt && (
              <p className="mt-10 max-w-[68ch] rounded-2xl border border-line bg-surface-2 px-5 py-4 text-sm text-muted">
                You are reading an excerpt. While this book is in Kindle Unlimited, the course
                carries a short passage from each lesson, with the full text in the book itself.
              </p>
            )}
          </>
        )}
        {tab === 'slides' && <SlideDeck slides={props.slides} />}
        {tab === 'listen' && props.audio && (
          <div className="max-w-[68ch] rounded-3xl border border-line bg-surface p-6">
            <p className="mb-4 text-muted">
              Narrated by the author. {Math.max(1, Math.round(props.audio.seconds / 60))} min of the
              audiobook, from where this lesson begins.
            </p>
            <audio controls preload="none" src={props.audio.src} className="w-full">
              Your browser cannot play this audio.
            </audio>
          </div>
        )}
        {tab === 'practice' && props.practice && (
          <PracticePanel lessonId={props.lessonId} practice={props.practice} />
        )}
      </div>

      <Finish {...props} />
    </div>
  );
}

/** The lesson's HTML, with an editable runner wherever a runnable block was. */
function LessonBody(props: { readonly html: string; readonly runners: readonly Runner[] }) {
  // split() with a capture group alternates: html, index, html, index, ..., html.
  const parts = props.html.split(RUNNER_MARK);
  return (
    <div>
      {parts.map((part, i) => {
        if (i % 2 === 0) {
          return part.trim() ? (
            <div key={i} className="lesson-prose" dangerouslySetInnerHTML={{ __html: part }} />
          ) : null;
        }
        const runner = props.runners[Number(part)];
        return runner ? (
          <Suspense
            key={i}
            fallback={<pre className="my-8 rounded-2xl border border-line p-4">{runner.code}</pre>}
          >
            <CodeRunner language={runner.language} code={runner.code} />
          </Suspense>
        ) : null;
      })}
    </div>
  );
}

function SlideDeck({ slides }: { readonly slides: readonly Slide[] }) {
  const [index, setIndex] = useState(0);
  const go = useCallback(
    (step: number) => {
      setIndex((i) => Math.min(slides.length - 1, Math.max(0, i + step)));
    },
    [slides.length],
  );
  const slide = slides[index] as Slide;
  return (
    <section aria-roledescription="carousel" aria-label="Lesson slides" className="max-w-3xl">
      <div
        aria-live="polite"
        className="flex min-h-[22rem] flex-col justify-center rounded-3xl border border-line bg-gradient-to-br from-surface to-surface-2 p-10"
      >
        <p className="mb-3 text-xs uppercase tracking-[0.2em] text-faint">
          Slide {index + 1} of {slides.length}
        </p>
        <h2 className="font-display text-3xl leading-tight sm:text-4xl">{slide.title}</h2>
        <ul className="mt-6 space-y-3 text-lg leading-relaxed text-muted">
          {slide.points.map((point) => (
            <li key={point} className="flex gap-3">
              <span
                aria-hidden="true"
                className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-1"
              />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => {
            go(-1);
          }}
          disabled={index === 0}
          className="rounded-full border border-line px-4 py-2 text-sm disabled:opacity-40"
        >
          Previous slide
        </button>
        <button
          type="button"
          onClick={() => {
            go(1);
          }}
          disabled={index === slides.length - 1}
          className="rounded-full border border-line px-4 py-2 text-sm disabled:opacity-40"
        >
          Next slide
        </button>
      </div>
    </section>
  );
}

function Finish({ lessonId, next, previous, mapHref }: LessonPlayerProps) {
  const { done, complete } = useProgress();
  const finished = done.has(lessonId);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (!celebrate) return;
    const timer = setTimeout(() => {
      setCelebrate(false);
    }, 2400);
    return () => {
      clearTimeout(timer);
    };
  }, [celebrate]);

  return (
    <div className="mt-14 border-t border-line pt-8">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => {
            complete(lessonId);
            setCelebrate(true);
          }}
          disabled={finished}
          className="rounded-full bg-gradient-to-r from-accent-1 to-accent-3 px-6 py-3 font-semibold text-on-accent shadow-lg shadow-black/20 transition hover:brightness-110 disabled:cursor-default disabled:opacity-70"
        >
          {finished ? 'Lesson complete ✓' : 'Mark lesson complete'}
        </button>
        <p aria-live="polite" className="text-sm text-muted">
          {celebrate ? 'Nicely done. Your trail just grew a little.' : ''}
        </p>
      </div>
      {finished ? <SaveNudge /> : null}
      <nav aria-label="Lesson navigation" className="mt-8 grid gap-3 sm:grid-cols-2">
        {previous ? (
          <Link
            href={previous.href}
            className="rounded-2xl border border-line px-5 py-4 hover:border-accent-3"
          >
            <span className="block text-xs text-faint">Previous</span>
            <span className="font-display">{previous.title}</span>
          </Link>
        ) : (
          <Link
            href={mapHref}
            className="rounded-2xl border border-line px-5 py-4 hover:border-accent-3"
          >
            <span className="block text-xs text-faint">Back to</span>
            <span className="font-display">the course map</span>
          </Link>
        )}
        {next && (
          <Link
            href={next.href}
            className="rounded-2xl border border-line px-5 py-4 text-right hover:border-accent-3"
          >
            <span className="block text-xs text-faint">Next</span>
            <span className="font-display">{next.title}</span>
          </Link>
        )}
      </nav>
    </div>
  );
}

const NUDGE_DISMISSED = 'arcadia.nudge.dismissed';

/**
 * The moment of value: a guest just finished a lesson. Offer to keep that progress beyond this
 * device, once, and remember "not now" so it never nags.
 */
function SaveNudge() {
  const account = useAccount();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    setDismissed(window.localStorage.getItem(NUDGE_DISMISSED) !== null);
  }, []);
  if (account.status !== 'guest' || dismissed) return null;
  return (
    <aside className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-5 py-4">
      <p className="flex-1 text-sm text-muted">
        Your progress is saved on this device. Sign in to keep it on every device.
      </p>
      <button
        type="button"
        onClick={openSignIn}
        className="rounded-full bg-gradient-to-r from-accent-1 to-accent-3 px-4 py-2 text-sm font-semibold text-on-accent"
      >
        Save my progress
      </button>
      <button
        type="button"
        onClick={() => {
          window.localStorage.setItem(NUDGE_DISMISSED, new Date().toISOString());
          setDismissed(true);
        }}
        className="text-sm text-faint hover:text-ink"
      >
        Not now
      </button>
    </aside>
  );
}
