// The weekly challenge. GET: this week's questions (no answers) and a signed token, or the
// week's score once taken, or how many more checks are needed. POST `{ token, answers }`: the
// score and each answer. Signed-in learners; free learners' questions come from free lessons.
// 401: sign in. 403: cross-site. 413: body over 4 KB. 503: no ACTION_TOKEN_SECRET.
import { currentUser } from '../../../lib/auth';
import { sameOrigin } from '../../../lib/billing';
import { actionSecret, openChallenge, submitChallenge } from '../../../lib/assessment';
import { challengeRoute } from '../../../lib/assessment-routes';
import { reviewAccess } from '../../../lib/habit';

export const dynamic = 'force-dynamic';

const handle = (request: Request) =>
  challengeRoute(request, {
    secret: actionSecret(),
    userId: async (r) => (await currentUser(r))?.id ?? null,
    sameOrigin,
    open: async (userId) => openChallenge().run(userId, await reviewAccess(userId)),
    submit: (userId, token, answers) => submitChallenge().run(userId, token, answers),
  });

export const GET = handle;
export const POST = handle;
