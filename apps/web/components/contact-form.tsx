'use client';
// The contact form. The page is prerendered once for every environment, so the form asks
// /api/contact whether contact is open here and for this environment's Turnstile site key.
// Cloudflare's script loads only then, and only on this page.
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ): string;
  reset(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

type Availability = { kind: 'loading' } | { kind: 'closed' } | { kind: 'open'; siteKey: string };
type Sending =
  { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

const inputClass =
  'mt-2 w-full rounded-xl border border-line bg-bg px-3 py-2 text-ink placeholder:text-faint focus:border-accent-3 focus:outline-none';

export function ContactForm(props: {
  readonly topics: Readonly<Record<string, string>>;
  readonly maxMessage: number;
}) {
  const [availability, setAvailability] = useState<Availability>({ kind: 'loading' });
  const [sending, setSending] = useState<Sending>({ kind: 'idle' });
  const [token, setToken] = useState('');
  const [length, setLength] = useState(0);
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    fetch('/api/contact')
      .then((response) => response.json<{ open: boolean; siteKey: string | null }>())
      .then(({ open, siteKey }) => {
        setAvailability(open && siteKey ? { kind: 'open', siteKey } : { kind: 'closed' });
      })
      .catch(() => {
        setAvailability({ kind: 'closed' });
      });
  }, []);

  useEffect(() => {
    if (availability.kind !== 'open') return;
    const render = () => {
      if (!window.turnstile || !widget.current || widgetId.current !== null) return;
      widgetId.current = window.turnstile.render(widget.current, {
        sitekey: availability.siteKey,
        callback: setToken,
        'expired-callback': () => {
          setToken('');
        },
        'error-callback': () => {
          setToken('');
        },
      });
    };
    if (window.turnstile) {
      render();
      return;
    }
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    script.addEventListener('load', render);
    document.head.appendChild(script);
  }, [availability]);

  /** A Turnstile token is good once: after any refusal the visitor needs a fresh one. */
  const freshCheck = () => {
    setToken('');
    if (window.turnstile && widgetId.current !== null) window.turnstile.reset(widgetId.current);
  };

  async function send(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value : '';
    };
    setSending({ kind: 'sending' });
    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: field('name'),
          email: field('email'),
          topic: field('topic'),
          message: field('message'),
          token,
        }),
      });
      if (response.ok) {
        setSending({ kind: 'sent' });
        return;
      }
      const { error } = await response
        .json<{ error?: string }>()
        .catch(() => ({ error: undefined }));
      setSending({ kind: 'error', message: error ?? 'Your message could not be sent.' });
    } catch {
      setSending({
        kind: 'error',
        message: 'The site could not be reached. Check your connection and try again.',
      });
    }
    freshCheck();
  }

  if (availability.kind === 'loading') {
    return <p className="mt-10 text-sm text-faint">Loading the form…</p>;
  }
  if (availability.kind === 'closed') {
    return (
      <p className="mt-10 rounded-2xl border border-line bg-surface p-5 text-muted">
        The contact form is not open yet. Please check back soon.
      </p>
    );
  }
  if (sending.kind === 'sent') {
    return (
      <p role="status" className="mt-10 rounded-2xl border border-accent-3 bg-surface p-5 text-ink">
        Thank you. Your message is on its way, and the reply will come to the email address you
        gave.
      </p>
    );
  }

  return (
    <form onSubmit={(e) => void send(e)} className="mt-10 space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-sm text-muted">
          Your name
          <input name="name" required maxLength={100} autoComplete="name" className={inputClass} />
        </label>
        <label className="block text-sm text-muted">
          Your email
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            placeholder="you@example.com"
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-sm text-muted">
        What it is about
        <select name="topic" required defaultValue="question" className={inputClass}>
          {Object.entries(props.topics).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm text-muted">
        Your message
        <textarea
          name="message"
          required
          rows={7}
          maxLength={props.maxMessage}
          onChange={(e) => {
            setLength(e.target.value.length);
          }}
          className={inputClass}
        />
        <span className="mt-1 block text-right text-xs text-faint">
          {length.toLocaleString('en-US')} / {props.maxMessage.toLocaleString('en-US')}
        </span>
      </label>
      <div ref={widget} />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={sending.kind === 'sending'}
          className="rounded-xl bg-gradient-to-r from-accent-1 to-accent-3 px-5 py-2 font-semibold text-on-accent disabled:opacity-60"
        >
          {sending.kind === 'sending' ? 'Sending…' : 'Send message'}
        </button>
        <p aria-live="polite" className="text-sm text-accent-1">
          {sending.kind === 'error' ? sending.message : null}
        </p>
      </div>
    </form>
  );
}
