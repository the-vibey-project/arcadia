'use client';
// Who is signed in, as far as this browser knows. Pages are prerendered, so the server cannot
// say; the browser asks /api/auth/get-session, but only when it has a reason to think someone
// is signed in: a hint left by an earlier sign-in, or the `?signed-in` marker that social and
// email sign-ins land on. A guest reading a free chapter therefore costs no extra request.
import { useSyncExternalStore } from 'react';
import type { AuthClient } from './auth-client';
import { forgetProgress, syncProgress } from './progress';

const HINT = 'arcadia.account.v1';
const SIGNED_IN = 'signed-in';
const SIGN_IN_ERROR = 'sign-in-error';
/** Any component can ask the header to open the sign-in sheet. */
export const OPEN_SIGN_IN = 'arcadia:sign-in';

export interface AccountUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export type AccountState =
  | { readonly status: 'unknown' | 'guest'; readonly user: null }
  | { readonly status: 'signed-in'; readonly user: AccountUser };

const UNKNOWN: AccountState = { status: 'unknown', user: null };
const GUEST: AccountState = { status: 'guest', user: null };

let state: AccountState = UNKNOWN;
const listeners = new Set<() => void>();

function set(next: AccountState) {
  state = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useAccount(): AccountState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => UNKNOWN,
  );
}

export const loadAuthClient = (): Promise<AuthClient> =>
  import('./auth-client').then((m) => m.authClient);

function readHint(): AccountUser | null {
  try {
    const hint = JSON.parse(window.localStorage.getItem(HINT) ?? 'null') as AccountUser | null;
    return hint && typeof hint.id === 'string' ? hint : null;
  } catch {
    return null;
  }
}

/** Asks the server who is signed in, then brings progress into agreement with the account. */
export async function refreshAccount(): Promise<void> {
  const client = await loadAuthClient();
  const { data } = await client.getSession();
  if (!data) {
    window.localStorage.removeItem(HINT);
    set(GUEST);
    return;
  }
  const user: AccountUser = { id: data.user.id, name: data.user.name, email: data.user.email };
  window.localStorage.setItem(HINT, JSON.stringify(user));
  set({ status: 'signed-in', user });
  await syncProgress(user.id).catch(() => undefined);
}

let started = false;

/** Runs once per page load, from the header. Returns a sign-in error to show, if any. */
export function startAccount(): string | null {
  if (started) return null;
  started = true;
  const url = new URL(window.location.href);
  const arrived = url.searchParams.has(SIGNED_IN);
  const error = url.searchParams.get('error') ?? url.searchParams.get(SIGN_IN_ERROR);
  if (arrived || error !== null) {
    url.searchParams.delete(SIGNED_IN);
    url.searchParams.delete(SIGN_IN_ERROR);
    url.searchParams.delete('error');
    window.history.replaceState(window.history.state, '', url);
  }
  const hint = readHint();
  set(hint ? { status: 'signed-in', user: hint } : GUEST);
  if (arrived || hint) void refreshAccount();
  return error;
}

export async function signOut(): Promise<void> {
  const client = await loadAuthClient();
  await client.signOut();
  window.localStorage.removeItem(HINT);
  forgetProgress();
  set(GUEST);
}

export function openSignIn(): void {
  window.dispatchEvent(new Event(OPEN_SIGN_IN));
}

/** Where a redirecting sign-in returns: this page, marked so the header checks the session. */
export function returnTo(param: typeof SIGNED_IN | typeof SIGN_IN_ERROR = SIGNED_IN): string {
  const url = new URL(window.location.href);
  url.searchParams.set(param, param === SIGNED_IN ? '1' : 'failed');
  return `${url.pathname}${url.search}${url.hash}`;
}

export const errorReturn = () => returnTo(SIGN_IN_ERROR);

/** Error codes Better Auth adds to the return address, in words a learner can act on. */
export function describeSignInError(code: string): string {
  if (/expired|invalid_token|token/i.test(code)) {
    return 'That sign-in link has expired or was already used. Ask for a new one below.';
  }
  if (/access_denied|cancel/i.test(code)) return 'Sign-in was cancelled. Pick a way to try again.';
  return 'Sign-in did not finish. Please try again.';
}
