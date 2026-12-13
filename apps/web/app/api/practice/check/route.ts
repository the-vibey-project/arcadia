// Grades one in-lesson check. The page holds only the prompt and its choices; the answer and
// its explanation come from the private key, and only after the learner has answered. For a
// signed-in learner the first answer to each check is kept, the one a grade can count; later
// answers are graded and not stored. Premium lessons' checks need Pro, like their bodies.
// 400: bad body. 401: sign in. 402: Pro opens it. 403: cross-site. 404: no such check.
// 503: the key or the plan could not be read just now.
import { env } from 'cloudflare:workers';
import { GradeCheck } from '@arcadia/application';
import { D1CheckAttempts, R2PracticeKeys } from '@arcadia/infrastructure/edge';
import { currentUser } from '../../../../lib/auth';
import { accessStore, clock } from '../../../../lib/billing';
import { findLesson } from '../../../../lib/catalog';
import { earnQuietly } from '../../../../lib/habit';
import { checkAnswerFrom } from '../../../../lib/practice-answer';
import { privateFiles } from '../../../../lib/private-files';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export async function POST(request: Request): Promise<Response> {
  // As /api/progress: refuse a cross-site post, against the request's own origin.
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return json({ error: 'cross-site request' }, 403);
  }
  const answer = checkAnswerFrom(await request.json().catch(() => undefined));
  if (!answer) return json({ error: 'expected { lessonId, index, choice }' }, 400);
  const [book = '', chapter = '', lesson = ''] = answer.lessonId.split('/');
  const found = findLesson(book, chapter, lesson);
  if (found?.lesson.id !== answer.lessonId) return json({ error: 'no such check' }, 404);

  const user = await currentUser(request);
  const result = await new GradeCheck(
    new R2PracticeKeys(privateFiles()),
    new D1CheckAttempts(env.DB),
    accessStore(),
    clock,
    undefined,
    (error) => {
      console.error('practice: could not store an attempt', error);
    },
  ).execute({ ...answer, free: found.lesson.free, userId: user?.id ?? null });
  switch (result.status) {
    case 'graded': {
      const { correct, answer: right, explain, firstAttempt } = result;
      // Only the first answer to a check can earn XP, so retries farm nothing.
      if (user && firstAttempt && correct) await earnQuietly(user.id, 'check');
      return json({ correct, answer: right, explain, firstAttempt });
    }
    case 'locked':
      return user
        ? json({ error: 'Pro opens this lesson' }, 402)
        : json({ error: 'sign in first' }, 401);
    case 'unavailable':
      return json({ error: 'try again in a moment' }, 503);
    default:
      return json({ error: 'no such check' }, 404);
  }
}
