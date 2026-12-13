// Each member's podcast link version, on their learner row (migrations/0001_baseline.sql). No row means
// version 0; the first reset creates the row in UTC, as the daily email's switch does.
import type { PodcastVersionsInterface } from '@arcadia/application';
import type { D1Like } from '../account/d1-progress-store';

export class D1PodcastVersions implements PodcastVersionsInterface {
  constructor(private readonly db: D1Like) {}

  async version(userId: string): Promise<number> {
    const { results } = await this.db
      .prepare('SELECT podcastVersion FROM learner WHERE userId = ?')
      .bind(userId)
      .all();
    return (results[0] as { podcastVersion: number } | undefined)?.podcastVersion ?? 0;
  }

  async bump(userId: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO learner (userId, timeZone, podcastVersion) VALUES (?, 'UTC', 1)
         ON CONFLICT (userId) DO UPDATE SET podcastVersion = podcastVersion + 1`,
      )
      .bind(userId)
      .all();
  }
}
