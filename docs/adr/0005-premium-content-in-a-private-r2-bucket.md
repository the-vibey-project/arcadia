# ADR 0005: Premium content in a private R2 bucket

- **Status:** Accepted. **Date:** 2026-12-09

## Context

Some content is free and some is Pro. Free pages are prerendered and served from the Worker's
static assets (`ASSETS`) at no CPU cost (ADR 0001). Anything in `ASSETS` can be fetched by
anyone who knows its address, so a paid lesson placed there is not paid. Audio is large, and a
player makes many range requests; streaming them through the Worker would spend the 100,000
requests a day and the 10 ms CPU budget.

## Decision

- **Nothing premium goes in `ASSETS`.** Premium lesson bodies, practice answer keys, each
  book's card bank, challenge and exam banks, and quiz files live in the private R2 bucket
  bound as `PREMIUM` (`arcadia-premium`, and `arcadia-premium-preview` on preview).
- **The build splits the content.** `npm run content` writes free lesson bodies to
  `public/_lessons/` and premium ones to `.content/premium`, never under `public/`.
  `npm run premium:publish -w @arcadia/web -- --local|--preview|--production` uploads what
  changed; the deploy workflows run it before deploying, so a new page never asks for a missing
  body.
- **Pages are prerendered locked.** A premium lesson's page ships without its body. For a
  signed-in learner the browser asks `/api/lessons/<id>`, which checks the entitlement
  (`ReadPremiumLesson`) and streams the R2 object untouched: 401 asks for sign-in, 402 says Pro
  opens it. The response is `private, no-store`.
- **Audio goes out as short-lived links.** `/api/media/<book>/<chapter>/<lesson>` applies the
  lessons' access rule (`GetMediaLink`), then redirects to a presigned R2 link that expires in
  ten minutes (`R2Presigner`, `apps/web/lib/media-answer.ts`), so range requests go to R2,
  never the Worker. Without the R2 signing secrets, as in local development, it streams from
  the binding instead. A free clip is answered without reading the session.
- **Answers stay on the server.** Practice checks, quizzes, challenges and the final assessment
  are graded on the server against keys in the bucket; the browser never receives them.

## Consequences

- `test/premium-boundary.test.ts` fails the build when a locked lesson's body, a premium
  figure, a premium card or an answer key reaches `public/`.
- A Pro lesson costs one request with a session and entitlement read; its body is not parsed in
  the Worker.
- The podcast feed's episodes use the same ten-minute links.
- R2 storage is shared by every bucket on the account, and the free plan stores 10 GB. The
  deploy workflows check that the buckets stay under 8 GB before uploading
  (`apps/web/lib/r2-budget.ts`, `apps/web/scripts/r2-budget.ts`).
- Preview restricts paid content further to `PAID_ACCESS_ALLOWLIST` (ADR 0004).
