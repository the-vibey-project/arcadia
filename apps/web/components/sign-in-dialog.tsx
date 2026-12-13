'use client';
// The sign-in sheet: one click for a social account or a passkey, or an email link. No
// passwords. It shows only what this deployment can do (see /api/account/methods) and marks
// the method this browser used last, so a returning learner finds their button at once.
// Loaded lazily by the header, with the auth client, the first time someone opens it.
import { useEffect, useId, useRef, useState } from 'react';
import type { SocialProvider } from '../lib/sign-in-config';
import {
  describeSignInError,
  errorReturn,
  loadAuthClient,
  refreshAccount,
  returnTo,
} from './account';

interface Methods {
  readonly social: SocialProvider[];
  readonly email: boolean;
  readonly passkey: boolean;
}

type Status =
  | { readonly kind: 'idle' }
  | { readonly kind: 'busy'; readonly method: string }
  | { readonly kind: 'sent'; readonly email: string }
  | { readonly kind: 'error'; readonly message: string };

const LABEL = new Map<SocialProvider, string>([
  ['google', 'Google'],
  ['microsoft', 'Microsoft'],
  ['github', 'GitHub'],
  ['apple', 'Apple'],
]);

export default function SignInDialog({
  open,
  notice,
  onClose,
}: {
  readonly open: boolean;
  readonly notice: string | null;
  readonly onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [methods, setMethods] = useState<Methods | null>(null);
  const [lastUsed, setLastUsed] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<Status>(
    notice ? { kind: 'error', message: notice } : { kind: 'idle' },
  );

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  useEffect(() => {
    if (!open || methods) return;
    void fetch('/api/account/methods')
      .then((r) => r.json<Methods>())
      .then(setMethods)
      .catch(() => {
        setStatus({ kind: 'error', message: 'Could not reach the site. Check your connection.' });
      });
    void loadAuthClient().then((client) => {
      setLastUsed(client.getLastUsedLoginMethod());
    });
  }, [open, methods]);

  const busy = status.kind === 'busy';

  async function social(provider: SocialProvider) {
    setStatus({ kind: 'busy', method: provider });
    const client = await loadAuthClient();
    const { error } = await client.signIn.social({
      provider,
      callbackURL: returnTo(),
      errorCallbackURL: errorReturn(),
    });
    // On success the browser is already leaving for the provider.
    if (error) setStatus({ kind: 'error', message: describeSignInError(error.code ?? '') });
  }

  async function passkey() {
    setStatus({ kind: 'busy', method: 'passkey' });
    const client = await loadAuthClient();
    const result = await client.signIn.passkey();
    if (result.error) {
      setStatus({
        kind: 'error',
        message:
          'No passkey sign-in happened. If you have not added a passkey yet, sign in another way first, then add one from your account menu.',
      });
      return;
    }
    await refreshAccount();
    setStatus({ kind: 'idle' });
    onClose();
  }

  async function emailLink(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    setStatus({ kind: 'busy', method: 'magic-link' });
    const client = await loadAuthClient();
    const { error } = await client.signIn.magicLink({
      email: address,
      callbackURL: returnTo(),
      errorCallbackURL: errorReturn(),
    });
    setStatus(
      error
        ? {
            kind: 'error',
            message:
              error.status === 429
                ? 'Too many sign-in links were asked for. Try another way to sign in, or try again tomorrow.'
                : 'That email could not be sent. Check the address and try again.',
          }
        : { kind: 'sent', email: address },
    );
  }

  const badge = (method: string) =>
    lastUsed === method ? (
      <span className="ml-auto rounded-full bg-accent-3/15 px-2 py-0.5 text-xs text-accent-3">
        Last used
      </span>
    ) : null;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <div className="p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="font-display text-2xl font-semibold">
              Save your progress
            </h2>
            <p className="mt-1 text-sm text-muted">
              Sign in to keep your trail on every device. No password to remember.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 rounded-full px-2 text-2xl leading-none text-faint hover:text-ink"
          >
            ×
          </button>
        </div>

        <div className="mt-6 grid gap-3">
          {methods?.social.map((provider) => (
            <button
              key={provider}
              type="button"
              disabled={busy}
              onClick={() => void social(provider)}
              className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left font-medium transition hover:border-accent-3 disabled:opacity-60"
            >
              <ProviderMark provider={provider} />
              <span>
                {status.kind === 'busy' && status.method === provider
                  ? 'Opening…'
                  : `Continue with ${LABEL.get(provider) ?? provider}`}
              </span>
              {badge(provider)}
            </button>
          ))}
          {methods?.passkey ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void passkey()}
              className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left font-medium transition hover:border-accent-3 disabled:opacity-60"
            >
              <KeyMark />
              <span>
                {status.kind === 'busy' && status.method === 'passkey'
                  ? 'Waiting for your device…'
                  : 'Use a passkey'}
              </span>
              {badge('passkey')}
            </button>
          ) : null}
          {methods === null && status.kind !== 'error' ? (
            <p className="py-6 text-center text-sm text-faint">Loading sign-in options…</p>
          ) : null}
        </div>

        {methods?.email ? (
          <form onSubmit={(e) => void emailLink(e)} className="mt-6 border-t border-line pt-6">
            <label htmlFor={`${titleId}-email`} className="flex items-center text-sm text-muted">
              Or get a sign-in link by email {badge('magic-link')}
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id={`${titleId}-email`}
                type="email"
                required
                autoComplete="email webauthn"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
                placeholder="you@example.com"
                className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-ink placeholder:text-faint focus:border-accent-3 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-gradient-to-r from-accent-1 to-accent-3 px-4 py-2 font-semibold text-on-accent disabled:opacity-60"
              >
                {status.kind === 'busy' && status.method === 'magic-link' ? 'Sending…' : 'Send'}
              </button>
            </div>
          </form>
        ) : null}

        <p aria-live="polite" className="mt-5 min-h-5 text-sm">
          {status.kind === 'sent' ? (
            <span className="text-accent-2">
              Check your inbox at {status.email}. The link works once, for 10 minutes.
            </span>
          ) : status.kind === 'error' ? (
            <span className="text-accent-1">{status.message}</span>
          ) : null}
        </p>
      </div>
    </dialog>
  );
}

function KeyMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 text-accent-3" fill="none">
      <circle cx="8" cy="8" r="4.5" stroke="currentColor" strokeWidth="2" />
      <path
        d="M11.5 11.5 20 20m-3-3 2-2m-4.5-.5 2-2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ProviderMark({ provider }: { readonly provider: SocialProvider }) {
  switch (provider) {
    case 'google':
      return (
        <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
      );
    case 'microsoft':
      return (
        <svg aria-hidden="true" viewBox="0 0 21 21" className="size-5">
          <rect x="1" y="1" width="9" height="9" fill="#f25022" />
          <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
          <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
          <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
        </svg>
      );
    case 'github':
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-5" fill="currentColor">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
        </svg>
      );
    case 'apple':
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor">
          <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
        </svg>
      );
  }
}
