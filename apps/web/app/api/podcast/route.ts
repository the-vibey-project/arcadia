// The signed-in learner's podcast feeds, for the /account card: one per course for Pro, none
// otherwise. The page is prerendered, so the card asks here.
import { currentUser } from '../../../lib/auth';
import { feedOrigin, podcastLinks } from '../../../lib/podcast';
import { podcastAccess, podcastFile } from '../../../lib/podcast-wiring';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser(request);
  if (!user) return Response.json({ error: 'sign in first' }, { status: 401 });
  const access = podcastAccess();
  const links = access
    ? await podcastLinks(user.id, feedOrigin(request.url), access, podcastFile)
    : { pro: false, feeds: [] };
  return Response.json(links, { headers: { 'cache-control': 'private, no-store' } });
}
