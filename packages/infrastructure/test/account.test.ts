import { afterEach, describe, expect, it, vi } from 'vitest';
import { instant, isoDate } from '@arcadia/domain';
import {
  ConsoleEmailSender,
  D1ProgressStore,
  ROWS_PER_STATEMENT,
  BREVO_ENDPOINT,
  BrevoEmailSender,
  D1ContactQuota,
  TURNSTILE_ENDPOINT,
  TurnstileVerifier,
} from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

const at = (value: string) => instant(value);

describe('D1ProgressStore', () => {
  it('keeps the first record of each lesson, so a repeated claim writes nothing', async () => {
    const d1 = new SqliteD1();
    const store = new D1ProgressStore(d1);
    expect(
      await store.add('u1', [
        { lessonId: 'b/c/two', completedAt: at('2026-12-05T00:00:00Z') },
        { lessonId: 'b/c/one', completedAt: at('2026-12-04T00:00:00Z') },
      ]),
    ).toEqual(['b/c/two', 'b/c/one']);
    await store.add('u1', [
      { lessonId: 'b/c/two', completedAt: at('2026-12-03T00:00:00Z') },
      { lessonId: 'b/c/one', completedAt: at('2026-12-09T00:00:00Z') },
    ]);
    expect(
      await store.add('u1', [{ lessonId: 'b/c/one', completedAt: at('2026-12-01T00:00:00Z') }]),
    ).toEqual([]);
    expect(await store.list('u1')).toEqual([
      { lessonId: 'b/c/one', completedAt: '2026-12-04T00:00:00.000Z' },
      { lessonId: 'b/c/two', completedAt: '2026-12-05T00:00:00.000Z' },
    ]);
    expect(await store.list('someone-else')).toEqual([]);
  });

  it('writes a large record in one batch of bounded statements', async () => {
    const d1 = new SqliteD1();
    const many = Array.from({ length: ROWS_PER_STATEMENT * 2 + 1 }, (_, i) => ({
      lessonId: `b/c/l${i}`,
      completedAt: at('2026-12-04T00:00:00Z'),
    }));
    await new D1ProgressStore(d1).add('u1', many);
    expect(d1.batches).toEqual([3]);
    expect(await new D1ProgressStore(d1).list('u1')).toHaveLength(many.length);
  });

  it('makes no call for an empty record', async () => {
    const d1 = new SqliteD1();
    await new D1ProgressStore(d1).add('u1', []);
    expect(d1.batches).toEqual([]);
  });

  it('forgets a deleted user’s progress', async () => {
    const d1 = new SqliteD1();
    const store = new D1ProgressStore(d1);
    await store.add('u1', [{ lessonId: 'b/c/l', completedAt: at('2026-12-04T00:00:00Z') }]);
    d1.db.exec(`delete from "user" where id = 'u1'`);
    expect(await store.list('u1')).toEqual([]);
  });
});

const message = { to: 'a@example.com', subject: 'S', text: 'T', html: '<p>H</p>' };

const from = { name: 'Site', email: 's@example.com' };

describe('BrevoEmailSender', () => {
  it('posts the message in Brevo’s shape with the key in its api-key header', async () => {
    const calls: [RequestInfo | URL, RequestInit][] = [];
    const sender = new BrevoEmailSender('xkeysib-key', from, (url, init) => {
      calls.push([url, init ?? {}]);
      return Promise.resolve(new Response('{"messageId":"<1@relay>"}', { status: 201 }));
    });
    await sender.send(message);
    const [url, init] = calls[0] ?? ['', {}];
    expect(url).toBe(BREVO_ENDPOINT);
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('api-key')).toBe('xkeysib-key');
    expect(JSON.parse(init.body as string) as object).toEqual({
      sender: from,
      to: [{ email: 'a@example.com' }],
      subject: 'S',
      htmlContent: '<p>H</p>',
      textContent: 'T',
    });
  });

  it('fails loudly with Brevo’s reason, never the key', async () => {
    const sender = new BrevoEmailSender('xkeysib-key', from, () =>
      Promise.resolve(
        new Response('{"code":"unauthorized","message":"sender not valid"}', { status: 400 }),
      ),
    );
    const error = await sender.send(message).catch((e: unknown) => e);
    expect(String(error)).toContain('Brevo refused the email (400):');
    expect(String(error)).toContain('sender not valid');
    expect(String(error)).not.toContain('xkeysib-key');
  });

  it('uses the global fetch by default', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('{}', { status: 201 })));
    vi.stubGlobal('fetch', fetcher);
    await new BrevoEmailSender('k', from).send(message);
    expect(fetcher).toHaveBeenCalledWith(
      BREVO_ENDPOINT,
      expect.objectContaining({ method: 'POST' }),
    );
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ConsoleEmailSender', () => {
  it('prints to the console by default', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await new ConsoleEmailSender().send(message);
    expect(info).toHaveBeenCalledWith('[email to a@example.com] S\nT');
  });

  it('prints the message for the developer', async () => {
    const lines: string[] = [];
    await new ConsoleEmailSender((line) => lines.push(line)).send(message);
    expect(lines).toEqual(['[email to a@example.com] S\nT']);
  });
});

describe('email reply-to', () => {
  const reply = { ...message, replyTo: 'visitor@example.org' };

  it('Brevo sends replyTo when a message has one, and omits it otherwise', async () => {
    const bodies: Record<string, unknown>[] = [];
    const sender = new BrevoEmailSender('k', from, (_url, init) => {
      bodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
      return Promise.resolve(new Response('{}', { status: 201 }));
    });
    await sender.send(reply);
    await sender.send(message);
    expect(bodies[0]?.replyTo).toEqual({ email: 'visitor@example.org' });
    expect(bodies[1]).not.toHaveProperty('replyTo');
  });

  it('Brevo sends extra headers when a message has them, and omits them otherwise', async () => {
    const bodies: Record<string, unknown>[] = [];
    const sender = new BrevoEmailSender('k', from, (_url, init) => {
      bodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
      return Promise.resolve(new Response('{}', { status: 201 }));
    });
    const headers = {
      'List-Unsubscribe': '<https://x/u>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
    await sender.send({ ...message, headers });
    await sender.send(message);
    expect(bodies[0]?.headers).toEqual(headers);
    expect(bodies[1]).not.toHaveProperty('headers');
  });

  it('the console sender prints the reply-to', async () => {
    const lines: string[] = [];
    await new ConsoleEmailSender((line) => lines.push(line)).send(reply);
    expect(lines).toEqual(['[email to a@example.com, reply to visitor@example.org] S\nT']);
  });
});

describe('TurnstileVerifier', () => {
  const answer =
    (body: unknown, status = 200) =>
    () =>
      Promise.resolve(new Response(JSON.stringify(body), { status }));

  it("asks Cloudflare with the secret, the token and the visitor's address", async () => {
    const calls: [RequestInfo | URL, RequestInit][] = [];
    const verifier = new TurnstileVerifier('sec', (url, init) => {
      calls.push([url, init ?? {}]);
      return Promise.resolve(new Response('{"success":true}'));
    });
    expect(await verifier.verify('tok', '203.0.113.9')).toBe(true);
    expect(await verifier.verify('tok', null)).toBe(true);
    const [url, init] = calls[0] ?? ['', {}];
    expect(url).toBe(TURNSTILE_ENDPOINT);
    expect(init.method).toBe('POST');
    const form = init.body as FormData;
    expect([form.get('secret'), form.get('response'), form.get('remoteip')]).toEqual([
      'sec',
      'tok',
      '203.0.113.9',
    ]);
    expect((calls[1]?.[1].body as FormData).has('remoteip')).toBe(false);
  });

  it('is false when Cloudflare says no', async () => {
    const verifier = new TurnstileVerifier('sec', answer({ success: false }));
    expect(await verifier.verify('tok', null)).toBe(false);
  });

  it('throws when Cloudflare says its own setup is wrong, so a bad secret is reported', async () => {
    for (const code of ['invalid-input-secret', 'missing-input-secret', 'internal-error']) {
      const verifier = new TurnstileVerifier(
        'sec',
        answer({ success: false, 'error-codes': [code] }),
      );
      await expect(verifier.verify('tok', null), code).rejects.toThrow(code);
    }
  });

  it('is false, not an error, for a bad or reused token', async () => {
    const verifier = new TurnstileVerifier(
      'sec',
      answer({ success: false, 'error-codes': ['invalid-input-response', 'timeout-or-duplicate'] }),
    );
    expect(await verifier.verify('tok', null)).toBe(false);
  });

  it('throws when Cloudflare answers with an error', async () => {
    const verifier = new TurnstileVerifier('sec', answer({}, 500));
    await expect(verifier.verify('tok', null)).rejects.toThrow(/Turnstile/);
  });

  it('uses the global fetch by default', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('{"success":true}')));
    vi.stubGlobal('fetch', fetcher);
    expect(await new TurnstileVerifier('sec').verify('tok', null)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith(TURNSTILE_ENDPOINT, expect.anything());
  });
});

describe('D1ContactQuota', () => {
  const day = isoDate('2026-12-11');
  const next = isoDate('2026-12-12');

  it('counts messages per day and refuses past the limit without counting', async () => {
    const d1 = new SqliteD1();
    const quota = new D1ContactQuota(d1);
    expect([await quota.take(day, 2), await quota.take(day, 2), await quota.take(day, 2)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(await quota.take(next, 2)).toBe(true);
    expect(d1.db.prepare('select day, sent from contact_day order by day').all()).toEqual([
      { day: '2026-12-11', sent: 2 },
      { day: '2026-12-12', sent: 1 },
    ]);
  });
});
