// A book's challenge and exam banks in the private R2 bucket, written at deploy by
// scripts/publish-premium.ts: `challenge/<book>.json` (reviewed checks, by lesson) and
// `exam/<book>.json` (reviewed exam items). Answers are in them, so only the server reads them.
import {
  challengeBankKey,
  examBankKey,
  type ChallengeBankInterface,
  type ExamBankInterface,
  type QuizItem,
} from '@arcadia/application';
import type { R2KeyBucketLike } from '../content/r2-practice-keys';

export class R2ChallengeBank implements ChallengeBankInterface {
  constructor(private readonly bucket: R2KeyBucketLike) {}

  async book(slug: string): Promise<Readonly<Record<string, readonly QuizItem[]>>> {
    const object = await this.bucket.get(challengeBankKey(slug));
    return object ? (JSON.parse(await object.text()) as Record<string, QuizItem[]>) : {};
  }
}

export class R2ExamBank implements ExamBankInterface {
  constructor(private readonly bucket: R2KeyBucketLike) {}

  async book(slug: string): Promise<readonly QuizItem[]> {
    const object = await this.bucket.get(examBankKey(slug));
    return object ? (JSON.parse(await object.text()) as QuizItem[]) : [];
  }
}
