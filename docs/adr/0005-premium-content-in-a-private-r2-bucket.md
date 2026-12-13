# ADR 0005: Premium content in a private R2 bucket, or bundled into the Worker

- **Status:** Accepted. **Date:** 2026-12-09.
- **Amended:** 2026-12-13: `storage.privateFiles` (ADR 0014).

## Context

Some content is free and some is for the paid tier. Free pages are prerendered and served from
the Worker's static assets (`ASSETS`) at no CPU cost (ADR 0001). Anything in `ASSETS` can be
fetched by anyone who knows its address, so a paid lesson placed there is not paid. Audio is
large, and a player makes many range requests; streaming them through the Worker would spend
the 100,000 requests a day and the 10 ms CPU budget.

The first design kept every private file in an R2 bucket. Cloudflare asks for a payment card
before it turns R2 on, even on the free plan, so an operator who wants a site with no card on
file could not run one. A small catalog's private files also fit easily inside the 3 MiB Worker.

## Decision

- **Nothing premium goes in `ASSETS`.** Premium lesson bodies, practice answer keys, each
  course's card bank, challenge and exam banks, and quiz files are private files, read only on
  the server.
- **`storage.privateFiles` in `arcadia.config.ts` says where they live:**
  - `worker` (the default): the build compiles them into the Worker as lazy chunks
    (`import.meta.glob` in `apps/web/lib/private-files.ts`, served by `BundledObjects` in
    `packages/infrastructure/src/content/bundled-objects.ts`). A chunk loads only when a route
    asks for its file. No bucket and no R2 account are needed, and `premium:publish` has nothing
    to upload. There is no audio in this mode.
  - `r2`: the private bucket bound as `PREMIUM` (`arcadia-premium`, and
    `arcadia-premium-preview` on preview). `apps/web/wrangler.jsonc` ships with its
    `r2_buckets` lines commented out; uncomment them after creating the buckets. Narrated audio
    and large catalogs need this mode.
  - The choice is a build-time constant (`__PRIVATE_FILES__`), so an R2 site's Worker never
    carries the bundled copies. `BundledObjects` answers the same `get(key)` the R2 adapters
    call, so nothing above it changes.
- **The build splits the content.** `npm run content` writes free lesson bodies to
  `public/_lessons/` and premium ones to `.content/premium`, never under `public/`. In `r2`
  mode, `npm run premium:publish -w @arcadia/web -- --local|--preview|--production` uploads what
  changed; the deploy workflows run it before deploying, so a new page never asks for a missing
  body.
- **Pages are prerendered locked.** A premium lesson's page ships without its body. For a
  signed-in learner the browser asks `/api/lessons/<id>`, which checks the entitlement
  (`ReadPremiumLesson`) and streams the private file untouched: 401 asks for sign-in, 402 says
  the paid tier opens it. The response is `private, no-store`.
- **Audio goes out as short-lived links (R2 only).** `/api/media/<book>/<chapter>/<lesson>`
  applies the lessons' access rule (`GetMediaLink`), then redirects to a presigned R2 link that
  expires in ten minutes (`R2Presigner`, `apps/web/lib/media-answer.ts`), so range requests go
  to R2, never the Worker. Without the R2 signing secrets, as in local development, it streams
  from the binding instead. A free clip is answered without reading the session.
- **Answers stay on the server.** Practice checks, quizzes, challenges and the final assessment
  are graded on the server against private keys; the browser never receives them.

## Consequences

- `test/premium-boundary.test.ts` fails the build when a locked lesson's body, a premium
  figure, a premium card or an answer key reaches `public/`.
- A paid lesson costs one request with a session and entitlement read; its body is not parsed
  in the Worker.
- In `worker` mode the private files count toward the Worker's size gate (ADR 0007). A catalog
  that grows past it moves to `r2`.
- The podcast feed's episodes use the same ten-minute links, so podcasts are an `r2` feature too.
- R2 storage is shared by every bucket on the account, and the free plan stores 10 GB. The
  deploy workflows check that the buckets stay under 8 GB before uploading
  (`apps/web/lib/r2-budget.ts`, `apps/web/scripts/r2-budget.ts`).
- Preview restricts paid content further to `PAID_ACCESS_ALLOWLIST` (ADR 0004).
