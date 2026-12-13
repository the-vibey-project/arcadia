// One episode: GET /api/podcast/<book>/<token>/<chapter>/<lesson>.m4a. Apps download episodes
// long after reading the feed, so the feed links here, never to R2: this rechecks the link and
// Pro, then answers as the lesson player does, with a fresh ten-minute R2 link.
import { episodeTarget } from '../../../../../../../lib/podcast';
import { emptyResponse, mediaAnswer } from '../../../../../../../lib/media-answer';
import { podcastAccess, podcastFile } from '../../../../../../../lib/podcast-wiring';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ book: string; token: string; chapter: string; lesson: string }> },
): Promise<Response> {
  const { book, token, chapter, lesson } = await params;
  const access = podcastAccess();
  if (!access) return emptyResponse(404);
  const target = await episodeTarget(book, token, chapter, lesson, access, podcastFile);
  if (target.status !== 'ok') return emptyResponse(target.status);
  return mediaAnswer(request, { lessonId: target.lessonId, entitlement: target.entitlement });
}
