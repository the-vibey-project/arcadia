// What the sign-in sheet may offer on this deployment: the social providers whose keys are
// set, whether email links can be sent, and passkeys. Fetched only when someone opens the
// sheet, so guests reading a free chapter never cost a Worker request for it. It reads only
// settings: Better Auth stays unloaded until someone actually signs in.
import { signInMethods } from '../../../../lib/sign-in-config';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json(signInMethods(), { headers: { 'cache-control': 'public, max-age=300' } });
}
