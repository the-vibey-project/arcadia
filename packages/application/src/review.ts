// The daily review: up to 20 due cards and up to 5 new ones from finished lessons, across
// every book, and the ratings that schedule them (FSRS behind ReviewSchedulerInterface).
// Cards come from one private bank per book, so a session reads each book's bank once.
import { isReviewRating, type ReviewRating } from '@arcadia/domain';
import type { EarnXp } from './habit';
import type { ProgressStoreInterface } from './interfaces/account-ports.interface';
import type {
  Card,
  CardBankInterface,
  CardStateStoreInterface,
  LearnerClockInterface,
  ReviewAccess,
  ReviewCard,
  ReviewSchedulerInterface,
  StoredCard,
} from './interfaces/habit-ports.interface';

export const REVIEW_DUE = 20;
export const REVIEW_NEW = 5;
export const MAX_RATINGS = 25;
/** Cards a learner may review in one of their days: bounds XP and D1 writes per account. */
export const DAILY_REVIEWS = 200;
/**
 * Due states read per session. Cards that need Pro or left their bank are skipped, so the window
 * is wide enough that they cannot crowd out the ones the learner may review.
 */
const DUE_WINDOW = 500;

/** Where a book's card bank lives in the private bucket. */
export const cardBankKey = (bookSlug: string) => `cards/${bookSlug}.json`;

const lessonOf = (cardId: string) => cardId.split('#', 1)[0] as string;
const bookOf = (lessonId: string) => lessonId.split('/', 1)[0] as string;

/** Each book's bank, read at most once per use. */
class Banks {
  readonly #books = new Map<string, Promise<Readonly<Record<string, readonly Card[]>>>>();
  constructor(private readonly bank: CardBankInterface) {}

  async lesson(lessonId: string): Promise<readonly Card[]> {
    const book = bookOf(lessonId);
    let found = this.#books.get(book);
    if (!found) {
      found = this.bank.book(book);
      this.#books.set(book, found);
    }
    return (await found)[lessonId] ?? [];
  }

  async card(cardId: string): Promise<Card | undefined> {
    return (await this.lesson(lessonOf(cardId))).find((c) => c.id === cardId);
  }

  /** Whether the book's bank was read and holds lessons (a missing object is `{}`). */
  async loaded(bookSlug: string): Promise<boolean> {
    await this.lesson(`${bookSlug}/`);
    const bank = await this.#books.get(bookSlug);
    return bank !== undefined && Object.keys(bank).length > 0;
  }
}

export class BuildReviewSession {
  constructor(
    private readonly bank: CardBankInterface,
    private readonly states: CardStateStoreInterface,
    private readonly progress: ProgressStoreInterface,
    private readonly clock: LearnerClockInterface,
  ) {}

  async run(userId: string, access: ReviewAccess): Promise<ReviewCard[]> {
    const banks = new Banks(this.bank);
    const session: ReviewCard[] = [];
    const gone: string[] = [];
    for (const state of await this.states.due(userId, this.clock.now(), DUE_WINDOW)) {
      if (session.length === REVIEW_DUE) break;
      const lessonId = lessonOf(state.cardId);
      // Hidden (Pro lapsed): skipped, its schedule kept for when Pro returns.
      if (!access.canReview(lessonId)) continue;
      const card = await banks.card(state.cardId);
      if (card) session.push({ ...card, lessonId, isNew: false });
      // Edited or removed from a bank that loaded: its history can never be shown again.
      else if (await banks.loaded(bookOf(lessonId))) gone.push(state.cardId);
    }
    if (gone.length > 0) await this.states.forget(userId, gone);
    // One lookup per book, not per lesson, so a learner's long history costs a few queries.
    const known = new Map<string, Promise<ReadonlySet<string>>>();
    const knownIn = (book: string) => {
      let found = known.get(book);
      if (!found) {
        found = this.states.known(userId, book);
        known.set(book, found);
      }
      return found;
    };
    let fresh = 0;
    for (const { lessonId } of await this.progress.list(userId)) {
      if (fresh === REVIEW_NEW) break;
      if (!access.canReview(lessonId)) continue;
      const cards = await banks.lesson(lessonId);
      if (cards.length === 0) continue;
      const seen = await knownIn(bookOf(lessonId));
      for (const card of cards) {
        if (fresh === REVIEW_NEW) break;
        if (seen.has(card.id)) continue;
        session.push({ ...card, lessonId, isNew: true });
        fresh += 1;
      }
    }
    return session;
  }
}

/** `{ ratings: [{ cardId, rating }] }` as the browser sends it, untrusted. */
function ratingsIn(body: unknown): { cardId: string; rating: ReviewRating }[] {
  if (typeof body !== 'object' || body === null || !('ratings' in body)) return [];
  const { ratings } = body;
  if (!Array.isArray(ratings)) return [];
  const seen = new Set<string>();
  const out: { cardId: string; rating: ReviewRating }[] = [];
  for (const entry of ratings as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { cardId, rating } = entry as { cardId?: unknown; rating?: unknown };
    if (typeof cardId !== 'string' || !isReviewRating(rating) || seen.has(cardId)) continue;
    seen.add(cardId);
    out.push({ cardId, rating });
  }
  return out;
}

export class RateCards {
  constructor(
    private readonly bank: CardBankInterface,
    private readonly states: CardStateStoreInterface,
    private readonly scheduler: ReviewSchedulerInterface,
    private readonly earn: EarnXp,
    private readonly clock: LearnerClockInterface,
    private readonly progress: ProgressStoreInterface,
    /** A lost XP point or an unreadable card state is reported, never raised. */
    private readonly report: (error: unknown) => void,
  ) {}

  async run(
    userId: string,
    access: ReviewAccess,
    body: unknown,
  ): Promise<{ reviewed: number; xp: number }> {
    const banks = new Banks(this.bank);
    const known: { cardId: string; rating: ReviewRating }[] = [];
    for (const r of ratingsIn(body)) {
      if (known.length === MAX_RATINGS) break;
      if (access.canReview(lessonOf(r.cardId)) && (await banks.card(r.cardId))) known.push(r);
    }
    if (known.length === 0) return { reviewed: 0, xp: 0 };
    const left = DAILY_REVIEWS - (await this.earn.reviewedToday(userId));
    if (left <= 0) return { reviewed: 0, xp: 0 };
    const now = this.clock.now();
    const previous = await this.states.get(
      userId,
      known.map((r) => r.cardId),
    );
    // Only what the review would show: a card that is due, or a new card of a finished lesson.
    // So a rating sent twice, or a card rated before its time, changes nothing.
    const finished = known.some((r) => !previous.has(r.cardId))
      ? new Set((await this.progress.list(userId)).map((c) => c.lessonId))
      : new Set<string>();
    const valid = known
      .filter((r) => {
        const state = previous.get(r.cardId);
        return state ? state.due <= now : finished.has(lessonOf(r.cardId));
      })
      .slice(0, left);
    const next: StoredCard[] = [];
    for (const { cardId, rating } of valid) {
      try {
        const scheduled = await this.scheduler.next(
          previous.get(cardId)?.fsrs ?? null,
          rating,
          now,
        );
        next.push({ cardId, ...scheduled });
      } catch (error) {
        this.report(error);
      }
    }
    if (next.length === 0) return { reviewed: 0, xp: 0 };
    await this.states.save(userId, next);
    let xp = 0;
    try {
      xp = await this.earn.run(userId, 'review_card', next.length);
    } catch (error) {
      this.report(error);
    }
    return { reviewed: next.length, xp };
  }
}
