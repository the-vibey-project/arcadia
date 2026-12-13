// A lesson's narration. The access rule is the lessons' rule: free chapters for anyone, the
// rest for Pro. A free clip is answered without reading the session; only a locked one
// looks up who is listening and what they have paid for. The answer itself (a ten-minute R2
// link, or the streamed object locally) is lib/media-answer.ts.
import { type MediaLinkRequest } from '@arcadia/application';
import { entitlementOf } from '../../../../../../lib/billing';
import { mediaAnswer, mediaLinks } from '../../../../../../lib/media-answer';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ book: string; chapter: string; lesson: string }> },
): Promise<Response> {
  const { book, chapter, lesson } = await params;
  const lessonId = `${book}/${chapter}/${lesson}`;
  let ask: MediaLinkRequest = { lessonId, entitlement: null };
  if (mediaLinks().media.authorize(ask).status === 'forbidden') {
    ask = { lessonId, entitlement: await entitlementOf(request) };
  }
  return mediaAnswer(request, ask);
}
