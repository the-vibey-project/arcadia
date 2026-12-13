// Claims a book's certificate: POST `{ name }`, the name to print. Issued only on a passing
// grade, once per learner and book (a second claim returns the first). Pro only.
// 200 issued, 400 bad name, 401 sign in, 402 Pro, 403 cross-site, 404 no course, 409 not passed.
import { issueCertificate, proDeps } from '../../../../lib/assessment';
import { certificateRoute } from '../../../../lib/assessment-routes';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ book: string }> };

export const POST = async (request: Request, { params }: Params) =>
  certificateRoute(request, (await params).book, {
    ...proDeps(),
    issue: (userId, book, name) => issueCertificate().run(userId, book, name),
  });
