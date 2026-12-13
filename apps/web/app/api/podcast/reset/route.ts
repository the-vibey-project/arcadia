// "Reset my podcast links": a new link version, so every link issued before stops working.
import { currentUser } from '../../../../lib/auth';
import { sameOrigin, seeOther } from '../../../../lib/billing';
import { podcastAccess } from '../../../../lib/podcast-wiring';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const user = await currentUser(request);
  const access = podcastAccess();
  if (!user || !access || !sameOrigin(request)) return new Response(null, { status: 403 });
  await access.reset(user.id);
  return seeOther(request, '/account#podcast');
}
