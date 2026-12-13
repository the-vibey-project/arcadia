// A certificate, for anyone with its id: name, course, credits, hours, grade and date, never the
// account. 404 for an unknown or malformed id.
import { verifyCertificate } from '../../../../lib/assessment';
import { verifyRoute } from '../../../../lib/assessment-routes';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export const GET = async (request: Request, { params }: Params) =>
  verifyRoute(request, (await params).id, {
    verify: (id) => verifyCertificate().run(id),
  });
