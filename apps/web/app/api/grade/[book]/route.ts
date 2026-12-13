// A learner's course grade: the percent, letter, each part, what is missing, and their
// certificate once claimed. Pro only: 401 sign in, 402 Pro (with the learner's own certificate,
// if they claimed one before Pro lapsed), 404 no course.
import { describeCourseGrade, myCertificate, proDeps } from '../../../../lib/assessment';
import { gradeRoute } from '../../../../lib/assessment-routes';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ book: string }> };

export const GET = async (request: Request, { params }: Params) =>
  gradeRoute(request, (await params).book, {
    ...proDeps(),
    describe: (userId, book) => describeCourseGrade().run(userId, book),
    mine: (userId, book) => myCertificate().run(userId, book),
  });
