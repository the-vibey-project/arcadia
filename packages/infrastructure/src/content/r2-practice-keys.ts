// Practice answer keys in the private R2 bucket, written there at deploy by
// scripts/publish-premium.ts. Read only by GradeCheck, after its access check. A key is a few
// hundred bytes of our own build output, so it is parsed as it is, without a schema.
import type { PracticeKey, PracticeKeysInterface } from '@arcadia/application';
import { practiceKeyPath } from '@arcadia/application';

/** The slice of an R2 bucket binding this adapter needs. */
export interface R2KeyBucketLike {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

export class R2PracticeKeys implements PracticeKeysInterface {
  constructor(private readonly bucket: R2KeyBucketLike) {}

  async open(lessonId: string): Promise<PracticeKey | null> {
    const object = await this.bucket.get(practiceKeyPath(lessonId));
    return object ? (JSON.parse(await object.text()) as PracticeKey) : null;
  }
}
