'use client';
// Progress: completed lesson IDs in localStorage, so anyone can start a free chapter without
// an account. Once someone signs in, the same record syncs to their account (D1) and back.
//
// `owner` says whose record this is. A guest's record (no owner) is merged into the account
// that signs in, so progress made before signing in is never lost. A record owned by another
// account (a shared computer) is replaced by this account's, never merged into it.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { habitChanged } from './habit-events';

const KEY = 'arcadia.progress.v1';
const CHANGED = 'arcadia:progress';
const ENDPOINT = '/api/progress';

interface Stored {
  readonly completed: Record<string, string>;
  /** The account this record belongs to; absent for a guest. */
  readonly owner?: string;
}

function read(raw: string): Stored {
  try {
    // Another tab or an older version may have written anything here.
    const parsed = JSON.parse(raw) as { completed?: unknown; owner?: unknown } | null;
    const found = parsed?.completed;
    const completed =
      typeof found === 'object' && found !== null ? (found as Record<string, string>) : {};
    return typeof parsed?.owner === 'string' ? { completed, owner: parsed.owner } : { completed };
  } catch {
    return { completed: {} };
  }
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
};
const snapshot = () => window.localStorage.getItem(KEY) ?? '{}';
// The server and the first client render agree on "nothing done", so hydration is stable.
const serverSnapshot = () => '{}';

function write(next: Stored) {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGED));
}

async function send(method: 'GET' | 'POST', completed?: Record<string, string>) {
  const response = await fetch(ENDPOINT, {
    method,
    credentials: 'same-origin',
    ...(completed ? { headers: { 'content-type': 'application/json' } } : {}),
    // The time zone rides along, so lessons count on the learner's own date from the first one.
    ...(completed
      ? {
          body: JSON.stringify({
            completed,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        }
      : {}),
  });
  if (!response.ok) throw new Error(`progress sync failed (${response.status})`);
  return (await response.json<{ completed: Record<string, string> }>()).completed;
}

/**
 * Brings this browser and the account into agreement after sign-in or on a later visit.
 * The answer is the account's whole record, which becomes this browser's copy.
 */
export async function syncProgress(userId: string): Promise<void> {
  const local = read(snapshot());
  const mine = local.owner === undefined || local.owner === userId;
  const completed = await send(mine ? 'POST' : 'GET', mine ? local.completed : undefined);
  write({ completed, owner: userId });
  if (mine) habitChanged('sync');
}

/** Signing out leaves the next person on this browser a clean slate. */
export function forgetProgress(): void {
  write({ completed: {} });
}

export function useProgress() {
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const done = useMemo(() => new Set(Object.keys(read(raw).completed)), [raw]);
  const complete = useCallback((lessonId: string) => {
    const current = read(snapshot());
    const at = new Date().toISOString();
    write({ ...current, completed: { ...current.completed, [lessonId]: at } });
    // Signed in: save it to the account too. If that fails (offline), the local copy keeps it
    // and the next sync sends it, because a sync always sends this browser's whole record.
    if (current.owner !== undefined) {
      send('POST', { [lessonId]: at })
        .then(() => {
          habitChanged();
        })
        .catch(() => undefined);
    }
  }, []);
  return { done, complete };
}
