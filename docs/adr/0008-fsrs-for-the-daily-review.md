# ADR 0008: FSRS for the daily review

- **Status:** Accepted. **Date:** 2026-12-11

## Context

The plan gives every lesson a spaced review afterwards: a 5-minute daily review of flashcards.
It cites the evidence that spaced practice beats massed practice (g ≈ 0.28 in maths, and robust
elsewhere). Cards come from reviewed practice, and some belong to Pro lessons. The review must
fit the free plan: one session should read little from R2 and D1, and no account should be able
to spend D1's daily writes.

## Decision

- **FSRS schedules the cards**, through `ts-fsrs` (the Free Spaced Repetition Scheduler, as
  Anki uses). `TsFsrsScheduler` (`packages/infrastructure/src/habit/ts-fsrs-scheduler.ts`)
  wraps its `DefaultScheduler`, built once per isolate, behind the application's
  `ReviewSchedulerInterface`, so the domain never sees it.
- **The model is pinned to FSRS-7** (`TsFsrsScheduler.MODEL`) with the library's default
  parameters. Each card's whole state is stored as ts-fsrs's own JSON in D1's `card_state`
  (migration 0008), keyed by learner and card.
- **Card ids are `<lessonId>#` and the first 8 hex digits of SHA-256(front)**, computed at build
  time (`apps/web/scripts/build-content.ts`). Reordering a lesson's cards or editing a card's
  back keeps its history; editing its front starts a new card, which is right: it is a
  different card.
- **One private card bank per book**, `cards/<book>.json` in the premium bucket, holding only
  reviewed cards. A session reads at most one R2 object per book.
- **A session** (`BuildReviewSession`, `packages/application/src/review.ts`) serves up to 20
  due cards (`REVIEW_DUE`) and up to 5 new ones (`REVIEW_NEW`) from finished lessons, across
  every book. Ratings are Again, Hard, Good and Easy, posted in batches of up to 25.
- **Pro gating keeps schedules.** A premium lesson's cards need Pro. Losing Pro hides them from
  the session but leaves their `card_state` alone, so they return where they were.

## Consequences

- A rating counts only for a due card or a new card of a finished lesson, and at most 200 a
  learner's day (`DAILY_REVIEWS`, counted by migration 0009), so no account can farm XP or spend
  D1's writes. A reviewed card earns 1 XP.
- The due window reads 500 states, wide enough that cards hidden by a lapsed plan cannot crowd
  out the ones the learner may review. States of cards that left a loaded bank are forgotten.
- Changing the FSRS model means a migration of `card_state`.
- `ts-fsrs` is imported only by the habit routes (`apps/web/lib/habit.ts`).
- Boundary tests check that every lesson has cards, ids are unique, and no premium card or
  answer reaches `public/`.
