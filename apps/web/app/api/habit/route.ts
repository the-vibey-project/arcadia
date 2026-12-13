// The signed-in learner's streak, freezes, XP and level, worked out from their activity days
// on every read (nothing about the streak is stored). 401 for a guest.
import { currentUser } from '../../../lib/auth';
import { describeHabit } from '../../../lib/habit';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser(request);
  if (!user) return json({ error: 'sign in first' }, 401);
  return json(await describeHabit().run(user.id));
}
