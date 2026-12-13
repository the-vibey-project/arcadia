// A quiz assignment for its learner: GET /api/assignments/<book>/<slug> for the questions and a
// signed token, POST the same path `{ token, answers }` for the counts (quizRoute,
// lib/assessment-routes.ts). The answers and quotes never leave the server.
// 401: sign in. 402: Pro does this. 403: cross-site. 404: no such quiz (an unknown id or a
// longer path). 413: too big. 503: not open yet.
import { actionSecret, openQuiz, proDeps, submitQuiz } from '../../../../lib/assessment';
import { quizPath, quizRoute } from '../../../../lib/assessment-routes';
import { findAssignment } from '../../../../lib/catalog';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string[] }> };

async function handle(request: Request, { params }: Params): Promise<Response> {
  const id = quizPath((await params).id, (book, slug) => findAssignment(book, slug)?.assignment);
  return quizRoute(request, id ?? '', {
    ...proDeps(),
    known: () => id !== null,
    secret: actionSecret(),
    open: (userId, quiz) => openQuiz().run(userId, quiz),
    submit: (userId, quiz, token, answers) => submitQuiz().run(userId, quiz, token, answers),
  });
}

export function GET(request: Request, context: Params): Promise<Response> {
  return handle(request, context);
}

export function POST(request: Request, context: Params): Promise<Response> {
  return handle(request, context);
}
