// A signed-in learner's progress. GET answers with every finished lesson; POST stores claims
// (one lesson just finished, or a guest's whole record on first sign-in) and answers with the
// merged record, so the browser and every other device converge on one set. Guests never call
// this: their progress stays in localStorage until they sign in.
import { env } from 'cloudflare:workers';
import { SyncProgress } from '@arcadia/application';
import { MAX_COMPLETIONS, type Completion, type CompletionClaim } from '@arcadia/domain';
import { D1ProgressStore, SystemClock } from '@arcadia/infrastructure/edge';
import { currentUser } from '../../../lib/auth';
import { findLesson } from '../../../lib/catalog';
import { earnQuietly, rememberZone } from '../../../lib/habit';
import { timeZoneIn } from '../../../lib/time-zone';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

const answer = (record: readonly Completion[]) =>
  json({ completed: Object.fromEntries(record.map((c) => [c.lessonId, c.completedAt])) });

/** A lesson of the published catalog: progress for anything else is never stored. */
const exists = (lessonId: string) => {
  const [book = '', chapter = '', lesson = ''] = lessonId.split('/');
  return findLesson(book, chapter, lesson)?.lesson.id === lessonId;
};

const sync = () =>
  new SyncProgress(new D1ProgressStore(env.DB), new SystemClock(), undefined, exists);

/** `{ completed: { [lessonId]: isoInstant } }`, the shape localStorage already keeps. */
function claimsFrom(body: unknown): CompletionClaim[] | undefined {
  if (typeof body !== 'object' || body === null || !('completed' in body)) return undefined;
  const { completed } = body;
  if (typeof completed !== 'object' || completed === null || Array.isArray(completed))
    return undefined;
  const entries = Object.entries(completed);
  if (entries.length > MAX_COMPLETIONS) return undefined;
  if (!entries.every(([, at]) => typeof at === 'string')) return undefined;
  return entries.map(([lessonId, at]) => ({ lessonId, completedAt: at as string }));
}

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  return answer(await sync().list(user.id));
}

export async function POST(request: Request): Promise<Response> {
  // Session cookies are SameSite=Lax already; this also refuses a cross-site form post. The
  // request's own origin, not AUTH_URL: `wrangler dev` rewrites both to the route's host.
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return json({ error: 'cross-site request' }, 403);
  }
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  const body: unknown = await request.json().catch(() => undefined);
  const claims = claimsFrom(body);
  if (!claims) return json({ error: 'expected { completed: { lessonId: instant } }' }, 400);
  await rememberZone(user.id, timeZoneIn(body));
  const { record, added } = await sync().record(user.id, claims);
  // Each lesson earns XP once: only the ones this request stored for the first time.
  if (added > 0) await earnQuietly(user.id, 'lesson', added);
  return answer(record);
}
