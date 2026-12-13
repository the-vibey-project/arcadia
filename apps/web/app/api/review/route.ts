// The daily review. GET: today's cards (due ones first, then up to five new ones from finished
// lessons). POST: `{ ratings: [{ cardId, rating }] }`, Again 1 to Easy 4, at most 25 a request;
// answers `{ reviewed, xp }`. Signed-in learners only; premium lessons' cards need Pro.
// 401: sign in. 403: cross-site. 413: body over 8 KB.
import { currentUser } from '../../../lib/auth';
import { sameOrigin } from '../../../lib/billing';
import { buildReviewSession, lessonOf, rateCards, reviewAccess } from '../../../lib/habit';

export const dynamic = 'force-dynamic';

const MAX_BODY = 8 * 1024;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  const session = await buildReviewSession().run(user.id, await reviewAccess(user.id));
  return json({
    cards: session.map(({ id, lessonId, front, back, isNew }) => ({
      id,
      lessonId,
      lesson: lessonOf(lessonId)?.title ?? '',
      front,
      back,
      isNew,
    })),
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: 'cross-site request' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) {
    return json({ error: 'too many ratings at once' }, 413);
  }
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'too many ratings at once' }, 413);
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return json(await rateCards().run(user.id, await reviewAccess(user.id), body));
}
