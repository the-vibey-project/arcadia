import type { IsoDate } from '../../shared/iso-date';

export type Plan = 'free' | 'pro_monthly' | 'pro_annual' | 'founding_lifetime';

/** Derived from Stripe webhooks and stored in D1's `entitlement` table. */
export interface Entitlement {
  readonly plan: Plan;
  /** Last day of the paid period; `null` for free and lifetime plans. */
  readonly activeThrough: IsoDate | null;
  /** Given, not bought: no Stripe row, never stored (the site owner's own accounts). */
  readonly complimentary?: true;
}

export interface LessonAccess {
  /** 0-based chapter index from the segmentation policy. */
  readonly chapterIndex: number;
  /** `book.yaml` override: `true` frees a lesson, `false` locks even chapter 1. */
  readonly freeOverride?: boolean;
}

export interface AccessPolicyInterface {
  isFree(lesson: LessonAccess): boolean;
  hasPro(entitlement: Entitlement | null, today: IsoDate): boolean;
  canRead(lesson: LessonAccess, entitlement: Entitlement | null, today: IsoDate): boolean;
}
