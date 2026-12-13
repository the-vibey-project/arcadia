// The counts the achievements need, in one D1 statement: assignment quizzes taken (the 'quiz:'
// rows), scored weekly challenges (the 'boss:' rows, never a final) and certificates.
import type { AchievementCountsInterface } from '@arcadia/application';
import type { D1Like } from '../account/d1-progress-store';

const COUNTS = `SELECT
  (SELECT count(*) FROM assessment_attempt
     WHERE userId = ?1 AND assessmentId >= 'quiz:' AND assessmentId < 'quiz;') AS assignments,
  (SELECT count(*) FROM assessment_attempt
     WHERE userId = ?1 AND assessmentId >= 'boss:' AND assessmentId < 'boss;') AS challenges,
  (SELECT count(*) FROM certificate WHERE userId = ?1) AS certificates`;

export class D1AchievementCounts implements AchievementCountsInterface {
  constructor(private readonly db: D1Like) {}

  async counts(
    userId: string,
  ): Promise<{ assignments: number; challenges: number; certificates: number }> {
    const { results } = await this.db.prepare(COUNTS).bind(userId).all();
    const row = results[0] as { assignments: number; challenges: number; certificates: number };
    return {
      assignments: row.assignments,
      challenges: row.challenges,
      certificates: row.certificates,
    };
  }
}
