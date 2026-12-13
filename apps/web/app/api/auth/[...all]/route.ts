// Better Auth is a framework-agnostic Request -> Response handler; vinext route handlers
// receive a standard Request, so it mounts with no adapter.
import { getAuth } from '../../../../lib/auth';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getAuth().handler(request);
}

export function POST(request: Request): Promise<Response> {
  return getAuth().handler(request);
}
