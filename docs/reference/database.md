# Database reference (D1)

Every table, the migration that made it, and what the site keeps in it.
`test/docs-reference.test.ts` fails when a migration or a table is missing here.

- **Databases:** `learn` (production), `arcadia-preview` (preview), a local SQLite copy for
  `npm run dev` (`npm run db:migrate:local -w @arcadia/web`).
- **Migrations** live in `migrations/` and only ever add. The deploy workflows apply them before
  the Worker deploys, so new code never meets an old schema. Writes to the preview and production
  databases are the operator's.
- **Better Auth's tables** come from `npm run db:auth-migration -w @arcadia/web` after
  `lib/auth-options.ts` changes; commit the new migration.
- **Free-plan limits:** reads and writes past the daily limits fail, so routes read lean and
  batch writes. The usage alarms email at 70% of each meter.

## Migrations

| Migration                   | What it adds                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `0001_better_auth.sql`      | `user`, `session`, `account`, `verification`                                        |
| `0002_better_auth.sql`      | `passkey`                                                                           |
| `0003_lesson_progress.sql`  | `lesson_progress`                                                                   |
| `0004_billing.sql`          | `billing_customer`, `entitlement`, `founding_pass`, `stripe_event`                  |
| `0005_check_attempts.sql`   | `check_attempt`                                                                     |
| `0006_contact_day.sql`      | `contact_day`                                                                       |
| `0007_sign_in_link_day.sql` | `sign_in_link_day`                                                                  |
| `0008_habit_loop.sql`       | `learner`, `activity_day`, `card_state`                                             |
| `0009_review_limit.sql`     | `activity_day.reviews`                                                              |
| `0010_assignments.sql`      | `submission`, `grade`, `grading_job`, `grader_calibration`, `grader_usage` (unused) |
| `0011_notices.sql`          | `notice_log`                                                                        |
| `0012_daily_email.sql`      | `learner.dailyEmail`, `learner.lastDailyEmailDay`, `daily_email_day`                |
| `0013_assessments.sql`      | `assessment_attempt`, `certificate`                                                 |
| `0014_podcast.sql`          | `learner.podcastVersion`                                                            |

## Accounts (Better Auth)

| Table          | Keeps                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `user`         | One row per learner: name, email, whether it is verified.                                              |
| `session`      | Signed-in sessions, with their expiry.                                                                 |
| `account`      | Each sign-in method linked to a learner (Google, GitHub, Microsoft, Apple). No passwords are ever set. |
| `verification` | Magic-link tokens until they are used or expire.                                                       |
| `passkey`      | Passkeys: public keys and counters, never a private key.                                               |

## Learning and habit

| Table             | Keeps                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `lesson_progress` | `(userId, lessonId)` → when it was finished. A guest's local record merges in at sign-in.                                                  |
| `check_attempt`   | `(userId, checkId)` → whether the first attempt was right. Check ids are `<lessonId>#<n>`.                                                 |
| `learner`         | Time zone (an unknown zone counts as UTC), the daily email switch and last send day, and `podcastVersion` for resetting feed links.        |
| `activity_day`    | `(userId, day)` → XP earned and reviews done on the learner's local day. Streaks and freezes are worked out from these rows, never stored. |
| `card_state`      | `(userId, cardId)` → each flashcard's FSRS state and due date. Card ids are `<lessonId>#` and 8 hex digits of SHA-256(front).              |

## Assessment and certificates

| Table                | Keeps                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assessment_attempt` | `(userId, assessmentId)` → best score, attempts, last attempt: `quiz:<id>` for a quiz, `boss:<week>` for a weekly challenge, `final:<book>` for a final. |
| `certificate`        | One per learner and book, frozen at issue: the printed name, course, hours, grade and date. `/verify/<id>` reads it.                                     |
| `submission`         | Essays and code from before quizzes replaced them (2026-12-12). Unused; kept in D1.                                                                      |
| `grade`              | Grades of those submissions. Unused.                                                                                                                     |
| `grading_job`        | The old grading queue. Unused.                                                                                                                           |
| `grader_calibration` | The old grader's calibration. Unused.                                                                                                                    |
| `grader_usage`       | Workers AI neurons the old grader spent per day. Unused.                                                                                                 |

## Payments

| Table              | Keeps                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| `billing_customer` | Each learner's Stripe customer id.                                                                          |
| `entitlement`      | The learner's plan and how long it lasts. Only the Stripe webhook writes it, after re-reading the customer. |
| `founding_pass`    | Founding Member payments, and refunds, which count the seats sold.                                          |
| `stripe_event`     | Webhook event ids already handled, so a repeated event changes nothing.                                     |

## Rations and notices

| Table              | Keeps                                                                                              |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `contact_day`      | Contact messages sent per UTC day (at most 40).                                                    |
| `sign_in_link_day` | Sign-in links sent per day, for the site (150), each address (5) and each network (20).            |
| `daily_email_day`  | Daily emails reserved per UTC day (at most 108), reserved before sending.                          |
| `notice_log`       | Usage alarms sent, by kind (`usage:<meter>`, `usage:weekly`), so each goes once per meter per day. |
