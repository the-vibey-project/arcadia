'use client';
// The header's account control: "Sign in" for a guest, the learner's initial and a small menu
// once signed in (plan and billing, add a passkey, sign out). It owns the sign-in sheet, which any component
// can open with openSignIn(), and loads the sheet's code only when it is first needed.
import Link from 'next/link';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  describeSignInError,
  loadAuthClient,
  OPEN_SIGN_IN,
  signOut,
  startAccount,
  useAccount,
} from './account';

const SignInDialog = lazy(() => import('./sign-in-dialog'));

export function AccountButton() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [message, setMessage] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const error = startAccount();
    if (error !== null) {
      setNotice(describeSignInError(error));
      setLoaded(true);
      setOpen(true);
    }
    const show = () => {
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_SIGN_IN, show);
    return () => {
      window.removeEventListener(OPEN_SIGN_IN, show);
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !menuRef.current?.contains(event.target as Node)
      ) {
        setMenu(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menu]);

  async function addPasskey() {
    setMessage('Waiting for your device…');
    const client = await loadAuthClient();
    const result = await client.passkey.addPasskey();
    setMessage(
      result.error
        ? 'No passkey was added.'
        : 'Passkey added. Next time, sign in with Face ID, Touch ID or your device PIN.',
    );
  }

  const sheet = loaded ? (
    <Suspense fallback={null}>
      <SignInDialog
        open={open}
        notice={notice}
        onClose={() => {
          setOpen(false);
          setNotice(null);
        }}
      />
    </Suspense>
  ) : null;

  if (account.status !== 'signed-in') {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setLoaded(true);
            setOpen(true);
          }}
          // Until the browser knows, keep the space but do not offer a button that may vanish.
          className={`rounded-full border border-line px-4 py-1.5 text-sm text-ink transition hover:border-accent-3 ${account.status === 'unknown' ? 'invisible' : ''}`}
        >
          Sign in
        </button>
        {sheet}
      </>
    );
  }

  const { user } = account;
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase() || '?';
  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={`Account: ${user.name || user.email}`}
        onClick={() => {
          setMenu((m) => !m);
          setMessage('');
        }}
        className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-accent-1 to-accent-3 font-semibold text-on-accent"
      >
        {initial}
      </button>
      {menu ? (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-line bg-surface p-2 text-sm shadow-2xl"
        >
          <p className="truncate px-3 pb-2 pt-1 text-faint">{user.email}</p>
          <Link
            href="/account"
            role="menuitem"
            onClick={() => {
              setMenu(false);
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-ink hover:bg-bg"
          >
            Plan and billing
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => void addPasskey()}
            className="block w-full rounded-xl px-3 py-2 text-left text-ink hover:bg-bg"
          >
            Add a passkey
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(false);
              void signOut();
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-ink hover:bg-bg"
          >
            Sign out
          </button>
          <p aria-live="polite" className="px-3 text-xs text-muted">
            {message}
          </p>
        </div>
      ) : null}
    </div>
  );
}
