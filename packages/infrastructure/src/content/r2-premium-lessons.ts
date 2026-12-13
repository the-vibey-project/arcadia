// Premium lesson bodies in the private R2 bucket, written there at deploy by
// scripts/publish-premium.ts. Opened only after ReadPremiumLesson's entitlement check, and
// handed back as R2's own stream: the Worker never parses the JSON, so a premium lesson
// costs the request almost no CPU.
import type { PremiumLessonsInterface } from '@arcadia/application';
import { premiumLessonKey } from '@arcadia/application';

/** The slice of an R2 bucket binding this adapter needs. */
export interface R2LessonBucketLike {
  get(key: string): Promise<{ body: ReadableStream; size: number; httpEtag: string } | null>;
}

export interface PremiumLessonObject {
  readonly body: ReadableStream;
  readonly size: number;
  readonly etag: string;
}

export class R2PremiumLessons implements PremiumLessonsInterface<PremiumLessonObject> {
  constructor(private readonly bucket: R2LessonBucketLike) {}

  async open(lessonId: string): Promise<PremiumLessonObject | null> {
    const object = await this.bucket.get(premiumLessonKey(lessonId));
    return object ? { body: object.body, size: object.size, etag: object.httpEtag } : null;
  }
}
