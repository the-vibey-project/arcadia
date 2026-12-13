'use client';
// The header's streak and level, for a signed-in learner only (loaded like the account plan:
// guests cost no request). It links to the daily review. On first load it also tells the
// server this browser's time zone when the account has another, so the streak follows the
// learner's own days.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAccount } from './account';
import { HABIT_CHANGED } from './habit-events';

interface HabitView {
  readonly streak: number;
  readonly freezes: number;
  readonly activeToday: boolean;
  readonly xp: number;
  readonly level: number;
  readonly timeZone: string | null;
}

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

async function fetchHabit(): Promise<HabitView | null> {
  const response = await fetch('/api/habit', { cache: 'no-store' });
  return response.ok ? response.json<HabitView>() : null;
}

/** Sends this browser's zone when the account's differs; true when it changed. */
async function syncZone(view: HabitView): Promise<boolean> {
  const zone = browserZone();
  if (!zone || view.timeZone === zone) return false;
  const response = await fetch('/api/learner', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ timeZone: zone }),
  });
  return response.ok;
}

const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

export function HabitChip() {
  const account = useAccount();
  const [view, setView] = useState<HabitView | null>(null);

  useEffect(() => {
    if (account.status !== 'signed-in') {
      setView(null);
      return;
    }
    let live = true;
    const load = async (first: boolean) => {
      let next = await fetchHabit();
      if (first && next && (await syncZone(next))) next = await fetchHabit();
      if (live) setView(next);
    };
    void load(true).catch(() => undefined);
    const refresh = () => void load(false).catch(() => undefined);
    window.addEventListener(HABIT_CHANGED, refresh);
    return () => {
      live = false;
      window.removeEventListener(HABIT_CHANGED, refresh);
    };
  }, [account.status]);

  if (!view) return null;
  const label = [
    `${plural(view.streak, 'day')} in a row${view.activeToday ? ', today included' : ''}`,
    plural(view.freezes, 'streak freeze'),
    `level ${String(view.level)}`,
    'open the daily review',
  ].join(', ');
  return (
    <Link
      href="/review"
      aria-label={label}
      title={label}
      className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-ink hover:border-accent-3"
    >
      <span aria-hidden="true" className={view.activeToday ? '' : 'opacity-40 grayscale'}>
        🔥
      </span>
      <span aria-hidden="true">{view.streak}</span>
      {view.freezes > 0 && (
        <span aria-hidden="true" className="text-accent-2">
          {'❄'.repeat(view.freezes)}
        </span>
      )}
      <span aria-hidden="true" className="text-faint">
        Lv {view.level}
      </span>
    </Link>
  );
}
