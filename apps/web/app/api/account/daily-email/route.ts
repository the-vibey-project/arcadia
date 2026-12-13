// The account page's "Daily email" switch: GET { on }, POST { on: boolean }. On by default.
import { currentUser } from '../../../../lib/auth';
import { sameOrigin } from '../../../../lib/billing';
import { dailyEmails } from '../../../../lib/daily-email';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  return json({ on: await dailyEmails().dailyEmail(user.id) });
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: 'cross-site request' }, 403);
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  const body = (await request.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== 'boolean') return json({ error: 'send { on: true | false }' }, 400);
  await dailyEmails().setDailyEmail(user.id, body.on);
  return json({ on: body.on });
}
