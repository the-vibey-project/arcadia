// The learner's time zone, sent by the browser (Intl's resolvedOptions), so the streak follows
// their own days. `{ timeZone }`; a zone that is not a real IANA zone is refused and nothing is
// stored. 400: not a time zone. 401: sign in. 403: cross-site.
import { currentUser } from '../../../lib/auth';
import { sameOrigin } from '../../../lib/billing';
import { setTimeZone } from '../../../lib/habit';
import { timeZoneIn } from '../../../lib/time-zone';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: 'cross-site request' }, 403);
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  const body: unknown = await request.json().catch(() => undefined);
  const zone = timeZoneIn(body);
  return (await setTimeZone().run(user.id, zone))
    ? json({ timeZone: zone })
    : json({ error: 'expected { timeZone } as an IANA time zone' }, 400);
}
