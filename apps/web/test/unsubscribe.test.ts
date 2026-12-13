import { describe, expect, it } from 'vitest';
import { ActionTokenSigner } from '@arcadia/platform';
import { unsubscribe, unsubscribeLink, UNSUBSCRIBE_TTL_SECONDS } from '../lib/unsubscribe';

const SECRET = 'test-secret';
const NOW = 1_800_000_000;
const ORIGIN = 'https://learn.example';

function deps(nowSeconds = NOW, secret: string | undefined = SECRET) {
  const turnedOff: string[] = [];
  return {
    turnedOff,
    deps: {
      secret,
      nowSeconds: () => nowSeconds,
      turnOff: (userId: string) => {
        turnedOff.push(userId);
        return Promise.resolve();
      },
    },
  };
}

const link = () => unsubscribeLink(ORIGIN, 'u1', SECRET, () => NOW);

describe('unsubscribe links', () => {
  it('point at the unsubscribe route with a year-long token for the learner', async () => {
    const url = new URL(await link());
    expect(`${url.origin}${url.pathname}`).toBe(`${ORIGIN}/api/email/unsubscribe`);
    const body = await new ActionTokenSigner(SECRET, () => NOW).verify(
      url.searchParams.get('t') ?? '',
      'unsubscribe',
    );
    expect(body.sub).toBe('u1');
    expect(body.exp).toBe(NOW + UNSUBSCRIBE_TTL_SECONDS);
  });

  it('GET shows a confirm page and changes nothing', async () => {
    const { deps: d, turnedOff } = deps();
    const response = await unsubscribe(new Request(await link()), d);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toContain('<form method="post"');
    expect(turnedOff).toEqual([]);
  });

  it('POST turns the daily email off, as RFC 8058’s one-click post does', async () => {
    const { deps: d, turnedOff } = deps();
    const response = await unsubscribe(
      new Request(await link(), { method: 'POST', body: 'List-Unsubscribe=One-Click' }),
      d,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('no more daily emails');
    expect(turnedOff).toEqual(['u1']);
  });

  it('refuses a forged, expired or missing token, and says so', async () => {
    const forged = await unsubscribeLink(ORIGIN, 'u1', 'other-secret', () => NOW);
    const late = deps(NOW + UNSUBSCRIBE_TTL_SECONDS + 1);
    for (const [url, d] of [
      [forged, deps()],
      [await link(), late],
      [`${ORIGIN}/api/email/unsubscribe`, deps()],
    ] as const) {
      const response = await unsubscribe(new Request(url, { method: 'POST' }), d.deps);
      expect(response.status).toBe(400);
      expect(await response.text()).toContain('account page');
      expect(d.turnedOff).toEqual([]);
    }
  });

  it('says the service is unavailable without a secret', async () => {
    const { deps: d } = deps(NOW, '');
    expect((await unsubscribe(new Request(await link()), d)).status).toBe(503);
  });
});
