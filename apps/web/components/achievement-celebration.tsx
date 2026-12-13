'use client';
// Celebrates an achievement when one is earned (spec §4). It asks /api/achievements after
// something that may have earned one (HABIT_CHANGED 'earned'); after a page-load sync only to
// take this device's first baseline (shouldCheck), and remembers what this browser has already
// celebrated (lib/achievement-seen).
import { useEffect, useState } from 'react';
import type { AchievementView } from '@arcadia/application';
import { newlyEarned, seenKey, shouldCheck } from '../lib/achievement-seen';
import { useAccount } from './account';
import { HABIT_CHANGED } from './habit-events';

const SHOW_MS = 5000;

function readSeen(key: string): string[] | null {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

export function AchievementCelebration() {
  const account = useAccount();
  const userId = account.status === 'signed-in' ? account.user.id : null;
  const [shown, setShown] = useState<string[]>([]);

  useEffect(() => {
    if (userId === null) return;
    const key = seenKey(userId);
    const check = (event: Event) => {
      const kind = event instanceof CustomEvent ? (event.detail as unknown) : undefined;
      if (!shouldCheck(kind, readSeen(key))) return;
      fetch('/api/achievements', { cache: 'no-store' })
        .then(async (r) =>
          r.ok ? (await r.json<{ achievements: AchievementView[] }>()).achievements : null,
        )
        .then((list) => {
          if (!list) return;
          const earned = list.filter((a) => a.earned);
          const { celebrate, remember } = newlyEarned(
            readSeen(key),
            earned.map((a) => a.id),
          );
          localStorage.setItem(key, JSON.stringify(remember));
          if (celebrate.length === 0) return;
          setShown(earned.filter((a) => celebrate.includes(a.id)).map((a) => a.title));
          void import('./confetti').then(({ burst }) => burst());
        })
        .catch(() => undefined);
    };
    window.addEventListener(HABIT_CHANGED, check);
    return () => {
      window.removeEventListener(HABIT_CHANGED, check);
    };
  }, [userId]);

  useEffect(() => {
    if (shown.length === 0) return;
    const timer = setTimeout(() => {
      setShown([]);
    }, SHOW_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {shown.length > 0 && (
        <div className="rise rounded-full border border-line bg-surface px-5 py-2.5 shadow-lg">
          {shown.map((title) => (
            <p key={title}>Achievement: {title}</p>
          ))}
        </div>
      )}
    </div>
  );
}
