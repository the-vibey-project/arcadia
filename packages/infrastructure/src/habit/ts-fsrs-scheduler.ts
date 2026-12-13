// FSRS (the Free Spaced Repetition Scheduler, as Anki uses) through ts-fsrs, behind the
// application's port so the domain never sees it. ts-fsrs builds its scheduler asynchronously,
// so it is built once per isolate, on first use. The card's whole state is stored as ts-fsrs's
// own JSON; only its two dates need reviving on the way back in.
import type { ReviewSchedulerInterface } from '@arcadia/application';
import { instant, type Instant, type ReviewRating } from '@arcadia/domain';
import { DefaultScheduler } from 'ts-fsrs';

/** ts-fsrs exports DefaultScheduler as a type too; it defaults to FSRS-7. */
type Scheduler = DefaultScheduler;
/** The card shape this scheduler's review takes (FSRS-7 adds a fast stability). */
type Card = Parameters<Scheduler['review']>[0]['card'];

const DATES = new Set(['dueAt', 'lastReviewAt']);

const revive = (json: string): Card =>
  JSON.parse(json, (key: string, value: unknown) =>
    DATES.has(key) && typeof value === 'string' ? new Date(value) : value,
  ) as Card;

export class TsFsrsScheduler implements ReviewSchedulerInterface {
  /** Stored states are this model's; change it only with a migration of card_state. */
  static readonly MODEL = 'FSRS-7';

  #scheduler: Promise<Scheduler> | undefined;

  async next(
    previous: string | null,
    rating: ReviewRating,
    at: Instant,
  ): Promise<{ due: Instant; fsrs: string }> {
    this.#scheduler ??= DefaultScheduler({ version: TsFsrsScheduler.MODEL });
    const scheduler = await this.#scheduler;
    const now = new Date(at);
    const card = previous === null ? scheduler.newCard({ now }) : revive(previous);
    const next = scheduler.review({ card, now, grade: rating }).card;
    return { due: instant(next.dueAt.toISOString()), fsrs: JSON.stringify(next) };
  }
}
