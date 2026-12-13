// A course's private feed: GET /api/podcast/<book>/<token>.xml (lib/podcast.ts).
import { feedOrigin, feedResponse } from '../../../../../lib/podcast';
import { podcastAccess, podcastFile } from '../../../../../lib/podcast-wiring';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ book: string; token: string }> },
): Promise<Response> {
  const { book, token } = await params;
  const access = podcastAccess();
  if (!access) return new Response(null, { status: 404 });
  return feedResponse(
    book,
    token,
    feedOrigin(request.url),
    access,
    podcastFile,
    request.headers.get('if-none-match'),
  );
}
