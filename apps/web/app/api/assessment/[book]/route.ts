// A book's final assessment. GET: the items (no answers) and a signed token, or why it is
// locked, or when the next attempt opens. POST `{ token, answers }`: the score and the best
// score. Pro only. 401 sign in, 402 Pro, 403 cross-site, 404 no course, 413 over 4 KB, 503 no
// ACTION_TOKEN_SECRET.
import { actionSecret, openFinal, proDeps, submitFinal } from '../../../../lib/assessment';
import { assessmentRoute } from '../../../../lib/assessment-routes';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ book: string }> };

const handle = async (request: Request, { params }: Params) =>
  assessmentRoute(request, (await params).book, {
    ...proDeps(),
    secret: actionSecret(),
    open: (userId, book) => openFinal().run(userId, book),
    submit: (userId, book, token, answers) => submitFinal().run(userId, book, token, answers),
  });

export const GET = handle;
export const POST = handle;
