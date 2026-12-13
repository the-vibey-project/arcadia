# ADR 0014: Private files in the Worker by default

- **Status:** Accepted. **Date:** 2026-12-13

## Context

Paid lesson bodies, practice answer keys, review cards, challenge and exam banks and quiz files
must never be public assets (ADR 0005). They lived in a private R2 bucket, filled at deploy.
That made R2 a requirement for every site, with its own binding, token permission, budget check
and upload step, even for a site with three free courses and no audio. R2 also needs a payment
method on the Cloudflare account, even on the free plan.

## Decision

- **`storage.privateFiles` in `arcadia.config.ts` chooses where they live.**
  - `worker` (the default): `npm run content` writes them under `apps/web/.content/`, and
    `lib/private-files.ts` bundles them into the Worker with `import.meta.glob`, each file a lazy
    chunk. `BundledObjects` (infrastructure) answers the same `get(key)` the routes already
    call on an R2 bucket, so no route changes with the setting.
  - `r2`: the files go to the private bucket as before (`PREMIUM` binding,
    `npm run premium:publish`).
- **The choice is made at build time** (`__PRIVATE_FILES__`, defined from `.content/site.json`),
  so a Worker never carries both paths' code for nothing.
- **Audio stays in R2.** Narration and podcast episodes are too large for the Worker; their
  routes answer 404 when there is no bucket.
- **Deploys skip what is not used.** `r2:budget` and `premium:publish` exit at once in worker
  mode, and `wrangler.jsonc` ships with the bucket lines commented out.

## Consequences

- A new site deploys with no R2 at all.
- Bundled files count toward the 3 MiB Worker limit and gate 9 (2.8 MiB). A large catalog
  moves to `r2`; the size gate says when.
- Bundled files are still never in `ASSETS`: they are module code, reachable only through the
  routes' entitlement checks. `test/premium-boundary.test.ts` holds this either way.
