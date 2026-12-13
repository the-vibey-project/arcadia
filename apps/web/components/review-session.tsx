'use client';
// The daily review. One card at a time: its front, Show answer (or space), then Again, Hard,
// Good or Easy (or 1 to 4), which FSRS turns into the card's next due date. Ratings go to the
// server every ten cards and at the end; any still unsent when the page is left go with
// sendBeacon, so a closed tab loses nothing.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { openSignIn, useAccount } from './account';
import { habitChanged } from './habit-events';
import { reviewKey } from './review-keys';

interface ReviewCard {
  readonly id: string;
  readonly lesson: string;
  readonly front: string;
  readonly back: string;
  readonly isNew: boolean;
}

type Rating = 1 | 2 | 3 | 4;
interface Pending {
  readonly cardId: string;
  readonly rating: Rating;
}

const RATINGS: readonly { rating: Rating; label: string; hint: string }[] = [
  { rating: 1, label: 'Again', hint: 'Forgot it' },
  { rating: 2, label: 'Hard', hint: 'Got it, slowly' },
  { rating: 3, label: 'Good', hint: 'Got it' },
  { rating: 4, label: 'Easy', hint: 'Knew it at once' },
];
/** Ratings sent per request; the server takes at most 25. */
const BATCH = 10;
const ENDPOINT = '/api/review';

type Load = 'loading' | 'error' | readonly ReviewCard[];

export function ReviewSession() {
  const account = useAccount();
  const [cards, setCards] = useState<Load>('loading');
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [earned, setEarned] = useState({ reviewed: 0, xp: 0 });
  const [streak, setStreak] = useState<number | null>(null);
  const pending = useRef<Pending[]>([]);
  /** Sends run one after another; the finish screen waits for the last. */
  const sending = useRef<Promise<void>>(Promise.resolve());
  /** The card index last rated: a card is rated once, however fast the keys come. */
  const rated = useRef(-1);

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    let live = true;
    fetch(ENDPOINT, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.json<{ cards: ReviewCard[] }>();
        if (live) setCards(body.cards);
      })
      .catch(() => {
        if (live) setCards('error');
      });
    return () => {
      live = false;
    };
  }, [account.status]);

  /** Sends what is waiting, after any send in flight; a failed batch goes back in the queue. */
  const send = useCallback(async () => {
    const batch = pending.current.splice(0, pending.current.length);
    if (batch.length === 0) return;
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ratings: batch }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const result = await response.json<{ reviewed: number; xp: number }>();
      setEarned((e) => ({ reviewed: e.reviewed + result.reviewed, xp: e.xp + result.xp }));
      habitChanged();
    } catch {
      pending.current.unshift(...batch);
    }
  }, []);
  const flush = useCallback(() => {
    sending.current = sending.current.then(send);
    return sending.current;
  }, [send]);

  // Leaving mid-session: whatever is unsent goes as a beacon (text/plain, which sendBeacon
  // always allows; the route reads the body as text).
  useEffect(() => {
    const leave = () => {
      if (pending.current.length === 0) return;
      const sent = navigator.sendBeacon(
        ENDPOINT,
        JSON.stringify({ ratings: pending.current.slice(0, 25) }),
      );
      if (sent) pending.current = [];
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
    };
  }, []);

  const list = Array.isArray(cards) ? (cards as readonly ReviewCard[]) : [];
  const card = list[index];
  const finished = list.length > 0 && index >= list.length;

  const rate = useCallback(
    (rating: Rating) => {
      if (!card || !revealed || rated.current === index) return;
      rated.current = index;
      pending.current.push({ cardId: card.id, rating });
      const last = index + 1 >= list.length;
      if (last || pending.current.length >= BATCH) void flush();
      setRevealed(false);
      setIndex((i) => i + 1);
    },
    [card, revealed, index, list.length, flush],
  );

  // The finish screen shows the streak as it now stands.
  useEffect(() => {
    if (!finished) return;
    let live = true;
    const show = async () => {
      await flush();
      const response = await fetch('/api/habit', { cache: 'no-store' });
      if (live && response.ok) setStreak((await response.json<{ streak: number }>()).streak);
    };
    void show().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [finished, flush]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const action = reviewKey(
        {
          key: event.key,
          repeat: event.repeat,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          target: event.target instanceof Element ? event.target : null,
        },
        revealed,
      );
      if (action === null || !card) return;
      event.preventDefault();
      if (action === 'reveal') setRevealed(true);
      else rate(action);
    };
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('keydown', keys);
    };
  }, [revealed, card, rate]);

  if (account.status === 'unknown') return null;
  if (account.status === 'guest') {
    return (
      <div className="rise rounded-3xl border border-line bg-surface p-8">
        <p className="mb-2 font-display text-2xl">Sign in to keep your streak</p>
        <p className="mb-6 text-muted">
          Each lesson you finish adds a few flashcards. Five minutes a day brings each one back just
          before you would forget it.
        </p>
        <button
          type="button"
          onClick={openSignIn}
          className="rounded-full bg-accent-3 px-5 py-2.5 font-medium text-on-accent"
        >
          Sign in
        </button>
      </div>
    );
  }
  if (cards === 'loading') return <p className="text-muted">Finding today’s cards…</p>;
  if (cards === 'error') {
    return (
      <p role="alert" className="rounded-3xl border border-line bg-surface p-8 text-muted">
        The review could not load just now. Try again in a moment.
      </p>
    );
  }
  if (list.length === 0) {
    return (
      <div className="rise rounded-3xl border border-line bg-surface p-8">
        <p className="mb-2 font-display text-2xl">Nothing to review right now</p>
        <p className="mb-6 text-muted">
          Finish a lesson to start your review, or come back tomorrow for the cards that fall due.
        </p>
        <Link
          href="/#courses"
          className="rounded-full border border-line px-5 py-2.5 hover:border-accent-3"
        >
          Choose a lesson
        </Link>
      </div>
    );
  }
  if (finished || !card) {
    return (
      <div className="rise rounded-3xl border border-line bg-surface p-8" aria-live="polite">
        <p className="mb-4 font-display text-3xl">Done for today</p>
        <dl className="grid grid-cols-3 gap-4 text-center">
          <div>
            <dt className="text-xs uppercase tracking-[0.2em] text-faint">Cards</dt>
            <dd className="font-display text-3xl">{earned.reviewed || list.length}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.2em] text-faint">XP</dt>
            <dd className="font-display text-3xl">+{earned.xp}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.2em] text-faint">Streak</dt>
            <dd className="font-display text-3xl">{streak ?? '…'}</dd>
          </div>
        </dl>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <p className="text-sm text-faint" aria-live="polite">
        Card {index + 1} of {list.length}
        {card.isNew ? ' · new' : ''} · {card.lesson}
      </p>
      <section
        aria-label="Flashcard"
        className="rise rounded-3xl border border-line bg-surface p-8"
        key={card.id}
      >
        <p className="font-display text-2xl leading-snug">{card.front}</p>
        {revealed && (
          <p
            className="mt-6 border-t border-line pt-6 text-lg leading-relaxed text-ink"
            aria-live="polite"
          >
            {card.back}
          </p>
        )}
      </section>
      {revealed ? (
        <div
          role="group"
          aria-label="How well did you know it?"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {RATINGS.map(({ rating, label, hint }) => (
            <button
              key={rating}
              type="button"
              onClick={() => {
                rate(rating);
              }}
              aria-keyshortcuts={String(rating)}
              className="rounded-2xl border border-line px-4 py-3 text-left hover:border-accent-3"
            >
              <span className="block font-medium">
                {label} <kbd className="ml-1 text-xs text-faint">{rating}</kbd>
              </span>
              <span className="block text-sm text-muted">{hint}</span>
            </button>
          ))}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setRevealed(true);
          }}
          aria-keyshortcuts="Space"
          className="rounded-full bg-accent-3 px-6 py-3 font-medium text-on-accent"
        >
          Show answer <kbd className="ml-1 text-xs opacity-70">space</kbd>
        </button>
      )}
    </div>
  );
}
