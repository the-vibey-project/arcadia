// A book's reviewed flashcards in the private R2 bucket (`cards/<book>.json`), written there at
// deploy by scripts/publish-premium.ts. Read only by the review routes, after a sign-in; which
// lessons' cards a learner may see is the application's ReviewAccess, not this adapter's.
import type { Card, CardBankInterface } from '@arcadia/application';
import { cardBankKey } from '@arcadia/application';
import type { R2KeyBucketLike } from './r2-practice-keys';

export class R2CardBank implements CardBankInterface {
  constructor(private readonly bucket: R2KeyBucketLike) {}

  async book(bookSlug: string): Promise<Readonly<Record<string, readonly Card[]>>> {
    const object = await this.bucket.get(cardBankKey(bookSlug));
    return object ? (JSON.parse(await object.text()) as Record<string, Card[]>) : {};
  }
}
