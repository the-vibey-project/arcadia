// Each lesson's practice summary, for the coursework outline's prompt. Reviewed or not: a
// draft summary still says what the lesson is about.
import type { LessonSummariesInterface } from '@arcadia/application';
import { PracticeLoader } from './practice-loader';

export class PracticeSummaries implements LessonSummariesInterface {
  readonly #practice: PracticeLoader;

  constructor(sourcesRoot: string) {
    this.#practice = new PracticeLoader(sourcesRoot);
  }

  async summaries(bookSlug: string): Promise<ReadonlyMap<string, string>> {
    const entries = await this.#practice.load(bookSlug);
    return new Map(entries.map((entry) => [entry.lessonId, entry.summary]));
  }
}
