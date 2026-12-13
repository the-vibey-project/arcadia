// The daily email's one-click unsubscribe. Each email carries a link with an ActionTokenSigner
// token (action `unsubscribe`, the learner's id as `sub`, valid a year) signed with
// ACTION_TOKEN_SECRET. GET shows a confirm page, so a mail scanner that follows links turns
// nothing off; POST turns the email off, which is also what a mail app's one-click
// List-Unsubscribe-Post sends (RFC 8058). No session is needed and none is read: the token is
// the proof. The account page's switch turns it back on.
import { ActionTokenSigner } from '@arcadia/platform';

export const UNSUBSCRIBE_TTL_SECONDS = 365 * 24 * 60 * 60;
const ACTION = 'unsubscribe';
const PATH = '/api/email/unsubscribe';

export interface UnsubscribeDeps {
  readonly secret: string | undefined;
  readonly nowSeconds: () => number;
  turnOff(userId: string): Promise<void>;
}

export async function unsubscribeLink(
  origin: string,
  userId: string,
  secret: string,
  nowSeconds: () => number,
): Promise<string> {
  const token = await new ActionTokenSigner(secret, nowSeconds).issue(ACTION, {
    ttlSeconds: UNSUBSCRIBE_TTL_SECONDS,
    payload: { sub: userId },
  });
  return `${origin}${PATH}?t=${token}`;
}

const page = (status: number, title: string, body: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.5rem;line-height:1.5"><h1>${title}</h1>${body}</body></html>`,
    {
      status,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' },
    },
  );

const ACCOUNT =
  '<p><a href="/account">Your account page</a> has the switch for the daily email.</p>';

export async function unsubscribe(request: Request, deps: UnsubscribeDeps): Promise<Response> {
  if (!deps.secret) return page(503, 'Not available', ACCOUNT);
  const url = new URL(request.url);
  const token = url.searchParams.get('t') ?? '';
  let userId: string;
  try {
    const body = await new ActionTokenSigner(deps.secret, deps.nowSeconds).verify(token, ACTION);
    if (typeof body.sub !== 'string') throw new Error('no learner in the token');
    userId = body.sub;
  } catch {
    return page(400, 'This link does not work', `<p>It is not valid or has expired.</p>${ACCOUNT}`);
  }
  if (request.method !== 'POST') {
    return page(
      200,
      'Stop the daily email?',
      `<form method="post" action="${PATH}?t=${encodeURIComponent(token)}"><button type="submit">Stop the daily email</button></form>${ACCOUNT}`,
    );
  }
  await deps.turnOff(userId);
  return page(200, 'Done', `<p>You will get no more daily emails.</p>${ACCOUNT}`);
}
