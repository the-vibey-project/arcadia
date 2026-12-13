'use client';
// The account page's switch for the daily email (on by default; the email's own unsubscribe
// link turns it off too).
import { useEffect, useId, useState } from 'react';
import { useAccount } from './account';

export function DailyEmailSwitch() {
  const account = useAccount();
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const id = useId();

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    void fetch('/api/account/daily-email', { cache: 'no-store' })
      .then(async (r) => (r.ok ? r.json<{ on: boolean }>() : null))
      .then((view) => {
        if (view) setOn(view.on);
      })
      .catch(() => {
        setError('The setting could not be loaded.');
      });
  }, [account.status]);

  if (account.status !== 'signed-in' || on === null) return null;
  const change = async (next: boolean) => {
    setError('');
    setOn(next);
    const response = await fetch('/api/account/daily-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ on: next }),
    }).catch(() => null);
    if (!response?.ok) {
      setOn(!next);
      setError('That did not save. Please try again.');
    }
  };
  return (
    <section className="rise rounded-3xl border border-line bg-surface p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-3">Email</p>
      <div className="mt-3 flex items-center justify-between gap-4">
        <label htmlFor={id} className="font-display text-3xl">
          Daily email
        </label>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => void change(e.target.checked)}
          className="h-5 w-5 accent-accent-3"
        />
      </div>
      <p className="mt-3 text-sm text-muted">
        One short email in your morning when there is something to do: cards due, a streak to keep,
        or a new grade. Never lesson text or answers.
      </p>
      {error && <p className="mt-2 text-sm text-accent-1">{error}</p>}
    </section>
  );
}
