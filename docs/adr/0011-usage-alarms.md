# ADR 0011: Usage alarms

- **Status:** Accepted. **Date:** 2026-12-12

## Context

The site runs on Cloudflare's free plan for $0 (ADR 0007). Past a daily free limit, D1 queries
fail rather than bill, so the site would break quietly. The owner wants an email before that
happens, and a weekly confirmation that the bill is still $0, which is M6's exit criterion. The
limits belong to the whole Cloudflare account, shared by preview and production.

## Decision

- **The production Worker's hourly Cron Trigger** (`0 * * * *` in `apps/web/wrangler.jsonc`)
  reads today's account usage (UTC) from Cloudflare's GraphQL Analytics API
  (`CloudflareUsage`, `packages/infrastructure/src/usage/cloudflare-usage.ts`). It runs after
  the daily learner email in `scheduled()` (`apps/web/worker/index.ts`); each job logs its own
  failure, so one cannot take the other down.
- **The meters and their free limits** (`METERS`, `packages/domain/src/usage/usage-policy.ts`):

  | Meter              | Limit           |
  | ------------------ | --------------- |
  | Worker requests    | 100,000 a day   |
  | D1 rows read       | 5,000,000 a day |
  | D1 rows written    | 100,000 a day   |
  | Workers AI neurons | 10,000 a day    |
  | R2 storage         | 10 GB stored    |

- **An alert at 70%** (`ALERT_AT`): a meter at or past 70% of its limit sends one email with the
  count, the limit, the percent and the hours until the 00:00 UTC reset. At most once per meter
  per UTC day, recorded in `notice_log` as `usage:<meter>` only after a successful send.
- **A weekly report on Mondays (UTC):** each meter's busiest day of the previous seven against
  its limit, and "Still on the free plan: $0." when no meter reached 100% (`usage:weekly`).
- **Production only.** `apps/web/lib/usage-alarms.ts` builds `CheckUsage` only with
  `SITE_ENV=production`, the secrets `ANALYTICS_API_TOKEN` (Account Analytics: Read only) and
  `CF_ACCOUNT_ID`, and a Brevo sender. Without them it does nothing. Emails go to
  `ADMIN_NOTIFY_EMAIL` through Brevo (ADR 0003).
- **Counts only**, never learners.

## Consequences

- A spike is caught within the hour it crosses 70%, the same day.
- About 8 emails a month at most, well inside Brevo's share.
- A failed read or send is logged and tried again the next hour.
- The Workers AI meter stays even though nothing spends neurons since essay grading went
  (ADR 0009).
- The plan's upgrade trigger for Workers Paid sits at about 70% of the request and D1 read
  limits, the same line the alarms warn at.

## Alternatives considered

- **A weekly GitHub Action**, as the plan first described: it would only report, missing
  spikes, and would need a second copy of the Brevo key. The Worker cron checks every hour and
  reuses Brevo and `notice_log`.
