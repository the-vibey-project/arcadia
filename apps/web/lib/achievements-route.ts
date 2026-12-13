// GET /api/achievements: the signed-in learner's twelve achievements, each with `earned`,
// derived on this read. No bindings here, so it is tested with doubles.
import type { AchievementView } from '@arcadia/application';

export interface AchievementsRouteDeps {
  userId(request: Request): Promise<string | null>;
  describe(userId: string): Promise<readonly AchievementView[]>;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function achievementsRoute(
  request: Request,
  deps: AchievementsRouteDeps,
): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
  const userId = await deps.userId(request);
  if (!userId) return json({ error: 'sign in first' }, 401);
  return json({ achievements: await deps.describe(userId) });
}
