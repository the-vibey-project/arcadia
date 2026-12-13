// A premium lesson's body for a Pro member. The page itself is prerendered with the lesson
// locked; for a signed-in learner it asks here, and opens the lesson when this answers 200.
// The body streams from the private R2 bucket untouched, so the request spends its CPU on
// the session and entitlement reads only. 401: sign in. 402: Pro opens it.
import { ReadPremiumLesson } from '@arcadia/application';
import { R2PremiumLessons } from '@arcadia/infrastructure/edge';
import { currentUser } from '../../../../../../lib/auth';
import { accessStore, clock } from '../../../../../../lib/billing';
import { privateFiles } from '../../../../../../lib/private-files';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'private, no-store' };

export async function GET(
  request: Request,
  { params }: { params: Promise<{ book: string; chapter: string; lesson: string }> },
): Promise<Response> {
  const { book, chapter, lesson } = await params;
  const user = await currentUser(request);
  const result = await new ReadPremiumLesson(
    accessStore(),
    new R2PremiumLessons(privateFiles()),
    clock,
  ).run({ lessonId: `${book}/${chapter}/${lesson}`, userId: user?.id ?? null });
  switch (result.status) {
    case 'ok':
      return new Response(result.body.body, {
        headers: {
          ...NO_STORE,
          'content-type': 'application/json; charset=utf-8',
          'content-length': String(result.body.size),
          etag: result.body.etag,
        },
      });
    case 'sign_in':
      return Response.json({ error: 'sign in first' }, { status: 401, headers: NO_STORE });
    case 'locked':
      return Response.json({ error: 'Pro opens this lesson' }, { status: 402, headers: NO_STORE });
    default:
      return new Response(null, { status: 404, headers: NO_STORE });
  }
}
