'use client';
// The account page's podcast card (M6): each course as a private feed for a Pro member, with
// one-tap links for Apple Podcasts and Overcast, a copy button for any other app, and a reset
// that cuts off every link issued before. Anyone else sees that it is part of Pro.
import { useEffect, useState } from 'react';
import { appLinks } from '../lib/podcast-apps';
import { useAccount } from './account';

interface Feeds {
  readonly pro: boolean;
  readonly feeds: readonly { book: string; title: string; url: string }[];
}

const button =
  'rounded-full border border-line px-3 py-1.5 text-sm text-ink transition hover:border-accent-3';

export function PodcastCard() {
  const account = useAccount();
  const [view, setView] = useState<Feeds | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    void fetch('/api/podcast', { cache: 'no-store' })
      .then(async (r) => (r.ok ? r.json<Feeds>() : null))
      .then(setView)
      .catch(() => undefined);
  }, [account.status]);

  if (account.status !== 'signed-in' || !view) return null;
  const copy = (url: string, book: string) => {
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(book);
    });
  };
  return (
    <section id="podcast" className="rise rounded-3xl border border-line bg-surface p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">Podcast</p>
      <h2 className="mt-3 font-display text-3xl">Listen as a podcast</h2>
      {!view.pro || view.feeds.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          Every course as a private podcast is part of{' '}
          <a href="/pricing" className="text-accent-3 underline">
            Pro
          </a>
          .
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm text-muted">
            Each course in the podcast app you already use, its lessons in order, chapter by
            chapter. These links are yours alone: they work while you have Pro.
          </p>
          <ul className="mt-6 space-y-4">
            {view.feeds.map((f) => {
              const links = appLinks(f.url);
              return (
                <li key={f.book} className="rounded-2xl bg-surface-2 p-4">
                  <p className="font-medium">{f.title}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={links.apple} className={button}>
                      Apple Podcasts
                    </a>
                    <a href={links.overcast} className={button}>
                      Overcast
                    </a>
                    <button
                      type="button"
                      className={button}
                      onClick={() => {
                        copy(f.url, f.book);
                      }}
                    >
                      {copied === f.book ? 'Copied' : 'Copy link'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <form method="post" action="/api/podcast/reset" className="mt-6">
            <button type="submit" className="text-sm text-accent-1 underline">
              Reset my podcast links
            </button>
            <p className="mt-1 text-xs text-faint">
              If a link was shared, reset: your old links stop working at once, and you add the new
              ones to your app.
            </p>
          </form>
        </>
      )}
    </section>
  );
}
