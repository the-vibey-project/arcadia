// Free = the loss-leader sample (chapter 1 of every course, unless book.yaml says
// otherwise). Everything else needs an active Pro or Founding entitlement.
import { onOrAfter, type IsoDate } from '../shared/iso-date';
import type {
  AccessPolicyInterface,
  Entitlement,
  LessonAccess,
} from './interfaces/access-policy.interface';

export class AccessPolicy implements AccessPolicyInterface {
  isFree(lesson: LessonAccess): boolean {
    return lesson.freeOverride ?? lesson.chapterIndex === 0;
  }

  hasPro(entitlement: Entitlement | null, today: IsoDate): boolean {
    switch (entitlement?.plan) {
      case 'founding_lifetime':
        return true;
      case 'pro_monthly':
      case 'pro_annual':
        // A lapsed card keeps access through the last paid day, never beyond it.
        return entitlement.activeThrough !== null && onOrAfter(entitlement.activeThrough, today);
      default:
        return false;
    }
  }

  canRead(lesson: LessonAccess, entitlement: Entitlement | null, today: IsoDate): boolean {
    return this.isFree(lesson) || this.hasPro(entitlement, today);
  }
}
