// What a learner has done in one book, for the course grade: first attempts at its checks
// (`check_attempt`) and the best score of each assignment quiz they took. A book's ids all
// start `<book>/`, so each query is a range scan on the primary key or an index.
import type { CourseRecordInterface } from '@arcadia/application';
import type { D1Like } from '../account/d1-progress-store';

const QUIZ_PREFIX = 'quiz:';

/** `<book>/` up to, not including, `<book>0`: '0' sorts right after '/'. */
const range = (book: string) => [`${book}/`, `${book}0`] as const;

export class D1CourseRecord implements CourseRecordInterface {
  constructor(private readonly db: D1Like) {}

  async checks(userId: string, book: string): Promise<{ correct: number; answered: number }> {
    const { results } = await this.db
      .prepare(
        `SELECT COUNT(*) AS answered, COALESCE(SUM(correct), 0) AS correct FROM check_attempt
         WHERE userId = ? AND checkId >= ? AND checkId < ?`,
      )
      .bind(userId, ...range(book))
      .all();
    // An aggregate always returns exactly one row.
    const row = results[0] as { answered: number; correct: number };
    return { correct: row.correct, answered: row.answered };
  }

  /** Scored quizzes: the `quiz:<id>` rows of `assessment_attempt`, whose best is a percentage. */
  async assignments(
    userId: string,
    book: string,
  ): Promise<{ assignmentId: string; best: number }[]> {
    const { results } = await this.db
      .prepare(
        `SELECT substr(assessmentId, ${String(QUIZ_PREFIX.length + 1)}) AS assignmentId, best
         FROM assessment_attempt
         WHERE userId = ? AND assessmentId >= ? AND assessmentId < ?
         ORDER BY assessmentId`,
      )
      .bind(userId, `${QUIZ_PREFIX}${book}/`, `${QUIZ_PREFIX}${book}0`)
      .all();
    return results as { assignmentId: string; best: number }[];
  }
}
