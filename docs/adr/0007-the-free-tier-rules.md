# ADR 0007: The free-tier rules

- **Status:** Accepted. **Date:** 2026-12-09

## Context

An Arcadia site must be able to run for $0 a month on Cloudflare's free plan. These are the
limits it lives inside; ADR 0001 measured the site against them:

| Limit           | Free plan                                                        |
| --------------- | ---------------------------------------------------------------- |
| Worker CPU      | 10 ms per request                                                |
| Worker size     | 3 MiB compressed                                                 |
| Worker requests | 100,000 a day                                                    |
| D1              | 5M rows read and 100k rows written a day; queries fail past them |
| KV              | 1,000 writes a day                                               |
| R2              | 10 GB stored (and a payment card on file before R2 turns on)     |

Past a D1 limit the site does not get a bill; its queries fail.

## Decision

- **Prerender everything.** Every page prerenders; the build fails when vinext reports one it
  could not (`apps/web/lib/prerender-check.ts`). Page and layout code never reads Cloudflare
  bindings; build-time `define`s carry what it needs. A missing page is answered from its
  prerendered copy (`apps/web/lib/missing-page.ts`).
- **No heavy work per request:** no runtime Markdown or MDX compilation, no password hashing
  (ADR 0002), no OG images rendered at the edge.
- **Heavy server code loads at startup, not in a request.** `apps/web/worker/index.ts` builds
  Better Auth while the Worker starts; routes that do not need a heavy import never load it
  (`lib/sign-in-config.ts`, the separate `@arcadia/infrastructure/stripe` entry).
- **A size gate under the limit.** `npm run size` (`scripts/check-worker-size.mjs`) fails above
  2.8 MiB gzipped. Heavy client libraries (Pyodide, editors, confetti) are lazy chunks.
- **Lean D1.** Keep reads lean and batch writes; bound what any one account can write (one
  progress row per lesson, 200 card ratings a day).
- **No KV.** The scaffold turned vinext's KV data cache off.
- **R2 is optional.** By default the private files are bundled into the Worker
  (`storage.privateFiles: 'worker'`, ADR 0005), so a site needs no R2 and no card on file. With
  `r2`, nothing premium goes in `ASSETS` and R2 is kept under 8 GB.
- **Every external service is optional.** Without its key a feature switches itself off and
  says so: no Stripe key, payments are not open; no Brevo key, no email sign-in links; no
  Turnstile keys, no contact form; no analytics token, no usage alarms.

## Consequences

- Warm requests mostly stay under 10 ms; a fresh isolate's first request often does not. ADR
  0001's "CPU per route" table has the measurements; re-measure after changes to startup,
  imports in the Worker entry or routing.
- In `worker` mode the private files count toward the size gate. A catalog that outgrows it
  moves to `r2`.
- Workers Paid ($5 a month) is the answer when requests near 70k a day, D1 reads near 3.5M a
  day, or Containers or Queues are needed. The usage alarms (ADR 0011) warn at 70%.
- The rules are written for agents in `AGENTS.md` ("Free-tier rules"), and the last two steps of
  `npm run gates` check size and prerendering.
