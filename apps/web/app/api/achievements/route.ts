// The signed-in learner's achievements, derived on this read (spec §4). 401 for a guest.
import { describeAchievements } from '../../../lib/achievements';
import { achievementsRoute } from '../../../lib/achievements-route';
import { currentUser } from '../../../lib/auth';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) =>
  achievementsRoute(request, {
    userId: async (r) => (await currentUser(r))?.id ?? null,
    describe: (userId) => describeAchievements().run(userId),
  });
