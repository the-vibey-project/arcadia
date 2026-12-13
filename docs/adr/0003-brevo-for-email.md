# ADR 0003: Brevo for email, rationed to its free plan

- **Status:** Accepted. **Date:** 2026-12-10

## Context

The site sends email for magic-link sign-in (ADR 0002), the contact form, the daily email to
learners and the owner's usage alarms (ADR 0011). Hosting must cost $0, so the sender must be
free at the volumes the site can reach. M3 first sent sign-in links through Resend, whose free
plan sends 100 emails a day.

## Decision

- **Brevo sends every email.** Its free plan sends 300 a day. `BrevoEmailSender`
  (`packages/infrastructure/src/account/email-senders.ts`) posts to Brevo's
  `/v3/smtp/email` and reports Brevo's reason on failure, never the key. It sits behind the
  application's email sender port. Secret: `BREVO_API_KEY`. `EMAIL_FROM`'s domain must be
  authenticated in Brevo. Without the key, nothing is sent.
- **The 300 are split before anything is sent**, each share counted in D1 per day:

  | Use                 | Daily cap | Code                                                                         | Table              |
  | ------------------- | --------- | ---------------------------------------------------------------------------- | ------------------ |
  | Sign-in links       | 150       | `SIGN_IN_LINKS_PER_DAY`, `packages/application/src/rationed-sign-in-link.ts` | `sign_in_link_day` |
  | Contact form        | 40        | `MAX_CONTACT_PER_DAY`, `packages/application/src/contact.ts`                 | `contact_day`      |
  | Daily learner email | 108       | `DAILY_EMAIL_CAP`, `packages/domain/src/habit/daily-email-policy.ts`         | `daily_email_day`  |

  That is 298, two to spare.

- **Sign-in links have two more rations:** 5 a day per address (so no one can flood a
  stranger's inbox from this domain) and 20 a day per network (so one machine cannot cycle
  through addresses). Addresses and networks are stored only as hashes. A used-up ration
  answers 429 and sends nothing (`RationedSignInLink`).
- **Daily emails** go at most 40 per hourly run, one Brevo call each, because each carries the
  learner's own one-click unsubscribe (`List-Unsubscribe` and `List-Unsubscribe-Post`,
  RFC 8058). Past the cap, the most recently active learners come first.
- **One design system for every email:** `EmailKit` (`packages/application/src/email/`),
  built from the approved mockups in `docs/superpowers/specs/email-mockups/` (2026-12-12):
  - table layout and inline styles
  - a solid colour under every gradient, because Outlook draws none
  - system and Georgia fonts, nothing loaded from elsewhere, so opening an email shows the
    reader to no third party
  - no remote images
  - every text and link escaped
  - well under Gmail's 102 KB clipping limit
- **Emails to the owner carry counts only**, never a learner or their work (`ADAM_ONLY`).

## Consequences

- A new kind of email must fit inside the split above, or the split must change.
- The rations were first 200 sign-in links a day (`585fce0`, 2026-12-11) and dropped to 150
  when the daily email arrived (`624a544`, 2026-12-12).
- `apps/web/test/__snapshots__/emails/` pins every email byte for byte, and
  `npm run email:samples -w @arcadia/web` sends each one, marked "[Sample]", to a real inbox.
- Locally, `SITE_ENV=development` prints magic links in the terminal instead of sending them.

## Alternatives considered

- **Resend:** used first in M3. Replaced because Brevo's free plan sends 300 a day against
  Resend's 100 (`7062a28`).
