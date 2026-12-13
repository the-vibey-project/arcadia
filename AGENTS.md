# AGENTS.md

Guidance for anyone changing Arcadia, people and coding agents alike. `CLAUDE.md` and `GEMINI.md`
are symlinks to this file.

## What this is

**Arcadia** is an open-source course site that runs for **$0 a month** on Cloudflare's free plan
(Workers, D1, and R2 when you want audio). An operator points it at their own Markdown, DOCX,
EPUB or LaTeX, sets one config file, and deploys. Every paid service is optional: payments
(Stripe), email (Brevo), the contact form (Turnstile), drafting help (Claude) and usage alarms
each turn on when their keys are set, and the site works without any of them.

## One config file

Everything that differs between two Arcadia sites lives in **`arcadia.config.ts`** at the
repository root: name, wordmark, tagline, address, author, legal names, the optional community
link, colours, course categories, prices and plans, the daily email budget, crawler rules, the
rights caps, the drafting model, the narration voice, extra private folder names, and where
private files are kept.

- The type and every default are in `packages/domain/src/site/` (`SiteConfig`,
  `DEFAULT_SITE_CONFIG`, `resolveSiteConfig`). The file holds only what differs.
- `packages/infrastructure/src/config/site-config-loader.ts` validates it with zod.
  `npm run content` (and so every build) checks it first and fails on a misspelt setting.
- The web app reads it through `apps/web/lib/site.ts` (`SITE`), the importer through
  `apps/importer/src/main.ts`. **Packages never import it**: each class takes the values it needs
  as constructor options, so the onion rules hold.
- Values a prerendered page needs are build-time: `vite.config.ts` reads the checked settings
  from `.content/site.json`, which `npm run content` writes. Never read Cloudflare bindings in page
  code that prerenders (gate 8).
- Secrets never go in it. They are Cloudflare secrets and GitHub secrets
  (`docs/runbooks/secrets.md`).

## Architecture: onion, enforced

```
packages/domain          pure TypeScript: no I/O, no Date.now(), no Math.random(), no third-party
packages/application     use cases + ports (interfaces/*.interface.ts); imports domain only
packages/infrastructure  adapters: D1, R2, Stripe, Better Auth, Brevo, readers, Claude
packages/platform        TypeScript port of vibey-bootstrap primitives (a leaf)
apps/web                 vinext app on Workers: presentation + composition root (ADR 0001)
apps/importer            the `arcadia` CLI: the second composition root
```

- Dependencies point inward. `npm run arch` (dependency-cruiser) enforces the contracts:
  `domain-independence`, `application-independence`, `platform-is-a-leaf`, `onion-layers`,
  `interfaces-declare-only`, `no-circular`.
- **Classes behind interfaces.** `x.ts` sits beside `interfaces/x.interface.ts`. Callers take
  the interface; tests pass doubles. Nothing is monkey-patched.
- The domain receives "today" and clocks as arguments. Never read the wall clock there.
- Composition roots are the only places that construct concrete adapters.

## Free-tier rules (Cloudflare Workers free plan)

- **10 ms CPU per request.** Prerender everything. No runtime Markdown/MDX compilation, no
  password hashing (auth is OAuth, passkeys and magic links only), no edge OG rendering.
- **Load heavy server code at startup, not in a request.** `apps/web/worker/index.ts` builds Better
  Auth while the Worker starts: startup has its own 1 s budget and is not billed to the request.
  Keep heavy imports out of routes that do not need them, as `lib/sign-in-config.ts` does for
  the sign-in methods list.
- **3 MiB compressed Worker.** Heavy client libraries (Pyodide, editors, confetti) are lazy chunks.
- **Nothing premium in `ASSETS`.** Paid lesson bodies, answer keys, review cards, challenge and
  exam banks and quiz files are private files, served only after a check on the server. Where
  they live is `storage.privateFiles`:
  - `worker` (the default): bundled into the Worker by `lib/private-files.ts`
    (`import.meta.glob` over `.content/`, `BundledObjects`). No bucket needed. They count toward
    the 3 MiB, so a large catalog moves to `r2`.
  - `r2`: the private bucket (`PREMIUM` binding, uncomment it in `wrangler.jsonc`), filled by
    `npm run premium:publish`. Narrated audio always needs this.
- D1 queries fail past the daily free limits: keep reads lean and batch writes.

## Content: privacy and rights

- The importer reads **only** paths allow-listed in `content/sources/catalog.yaml`. Never crawl
  a home folder, a cloud drive or `~/git`. `SourceCatalogPolicy` refuses personal, legal,
  medical, financial and client folders by name, plus any in `sources.deniedFolders`.
- `RightsPolicy` (domain) is the single source of the rights caps: while a book's text is
  `excerpt`, at most `rights.excerptFraction` of its words are published (default 10%), and an
  `excerpt` audiobook gives at most `rights.audioSampleSeconds`. Never bypass it.
- Importer workflow (`apps/importer`, `npm run arcadia -- <command>`):
  - `check` validates `catalog.yaml` and every `book.yaml`, privacy guard and categories
    included (a `category:` must be one of the config's `categories`).
  - `stage <book>` copies allow-listed manuscript files into `content/sources/<book>/manuscript/`
    and indexes the audiobook into `audio-index.json`. Catalog roots map to real folders in
    `content/sources/roots.local.yaml` (gitignored) or `ARCADIA_ROOT_<NAME>`; absolute paths
    never go in committed files. Audio files never enter git.
  - `import <book>|--all` writes `content/generated/<book>/` (manifest + one Markdown file per
    lesson). `.github/workflows/import.yml` does this on push and opens a PR.
  - `enrich <book>` drafts missing practice with Claude (`drafting.defaultModel`, `--model` to
    change). It prints the estimate and spends nothing without `--yes`; `--max-usd` caps a run
    (default $5, at list price) and it never makes a call whose worst case would pass the cap.
    Drafts land in `practice.yaml` with `reviewed: false`; `enrich-cache.json` makes re-runs free
    for unchanged lessons. By default it runs through Claude Code (`claude -p`, no tools, no
    settings or plugins) on Claude Code's own login; API keys in the shell are kept away from it.
    `--via api` uses the Anthropic API instead. Either way a sign-in check runs first. CI never
    drafts. Only `apps/importer` imports `@arcadia/infrastructure/enrich`, so neither the SDK nor
    this code reaches the Worker.
  - `slides <book>` drafts each lesson's slide deck the same way (`slides.yaml`,
    `slides-cache.json`). `DeckPolicy` keeps a deck only when every `##` section has a slide,
    there is a slide per ~350 words, and every slide has 3 or 4 points.
  - `coursework <book>` drafts units and multiple-choice quizzes with the same flags. The first
    run drafts `coursework-outline.yaml` (`arcadia.coursework-outline/v2`: 3 to 5 units) and stops
    so the author can edit it; the next drafts one quiz per unit into `course.yaml` with
    `reviewed: false`. `QuizPolicy` keeps a quiz with 6 to 12 questions, each with one right choice
    and a quote found verbatim in the unit's lessons, answers spread across positions, the right
    choice neither strictly the longest nor the shortest in more than a third of the questions
    (`MAX_LENGTH_TELL_SHARE`), 0.25 to 2 hours, and a scenario of at most 250 words. No quiz prompt
    may copy a practice check of its unit. Once `course.yaml` has a quiz, `check` fails while a
    quiz the outline asks for is missing.
  - `approve <book>` approves every unreviewed practice entry, deck and quiz that still passes
    its policy, and lists any it keeps unreviewed.
  - `review <book>` serves a review screen on `http://127.0.0.1:4321/` (`--port`): each draft
    beside its lesson, with Approve, Save edit and Drop. It answers only its own page (Host check
    and a per-run token).
  - `audio <book>` (`--push local|preview|production`) narrates every lesson: the audiobook's
    stretch where the import aligned one, otherwise Kokoro (`tools/kokoro`, voice
    `narration.voice`, run through `uv` with MLX, so **Apple silicon only**; a narration is remade
    only when its text changes). Audio goes to the private bucket, so it needs
    `storage.privateFiles: 'r2'`.
  - Readers: Markdown folders/files, and DOCX/EPUB/LaTeX/ODT/HTML via pandoc. PDF and Fountain
    readers are not built yet.

## Quality gates (all must pass: `npm run gates`)

1. `npm run secrets`: no live key in any tracked file (`scripts/secret-scan.ts`)
2. `eslint`, with `eslint-plugin-security`
3. `prettier --check`
4. `tsc --strict`
5. vitest at **100% per-layer coverage** for the four packages (floors guarded by
   `test/coverage-floors.test.ts`); `apps/web/lib` and `apps/importer/src` at what they reached
   (`APP_FLOORS` in `vitest.config.ts`), raised as tests are added, never lowered
6. `depcruise` onion contracts
7. `npm audit` (high)
8. Every page prerenders: the build fails when vinext reports a page it could not prerender
   (`apps/web/lib/prerender-check.ts`), or one without a title, description, and canonical or
   noindex (`lib/seo-check.ts`)
9. Worker size ≤ 2.8 MiB gzipped (`npm run build:web && npm run size`)

Browser tests sit outside the gates (they need a served build): after `npm run build:web`,
`npm run e2e -w @arcadia/web` runs Playwright + axe (WCAG 2.1 AA) on every page in the sitemap,
the signed-in screens and the 404, desktop and mobile; with the build served (`npm start`),
`npm run lighthouse -w @arcadia/web` holds a sample of pages to `lib/lighthouse-floors.ts`.
`.github/workflows/browser.yml` runs both on release PRs into `main` and on demand.

## vibey-bootstrap port (`packages/platform`)

vibey-bootstrap is Python-only, so its primitives are ported here (a capability gap, stated in
each file header). `ActionTokenSigner` is **wire-compatible** with `vibey_bootstrap.tokens`; its
golden test vector was produced by the Python implementation. Keep it byte-identical.

## Local development

- `npm run setup` writes the basics into `arcadia.config.ts` and `wrangler.jsonc` and creates
  `apps/web/.dev.vars` with fresh secrets. Or copy `apps/web/.dev.vars.example` by hand.
- `npm run db:migrate:local -w @arcadia/web`, then `npm run dev -w @arcadia/web`, or build and
  `npm start -w @arcadia/web` to run the Worker as Cloudflare does (http://localhost:8787).
- The schema starts from `migrations/0001_baseline.sql`; later migrations only add. Better Auth
  refuses to start without its tables: after changing `lib/auth-options.ts`, run
  `npm run db:auth-migration -w @arcadia/web` and commit the new `migrations/*.sql`.
- After editing `wrangler.jsonc`, rerun `npm run types -w @arcadia/web`.
- `npm start` passes `--local-upstream localhost:8787`: without it, `wrangler dev` rewrites every
  request's URL and `Origin` to the production route's host, and Better Auth refuses sign-ins.

## How the features work

- **Sign-in.** Google, Microsoft, GitHub and Apple each appear only once their keys are secrets;
  passkeys always; email links where `BREVO_API_KEY` is set and `EMAIL_FROM`'s domain is
  authenticated in Brevo. With `SITE_ENV=development` links print in the terminal; never set
  `development` in production. Only providers that verify every email are trusted for account
  linking (`TRUSTED_PROVIDERS`); never add Microsoft. Better Auth's own rate limit is switched on
  explicitly (it keys on `NODE_ENV`, which a Worker never sets). Every response gets the headers
  in `lib/security-headers.ts`.
- **The email budget.** `email.dailyBudget` (default 300, Brevo's free plan) is split by
  `emailBudget()`: half for sign-in links (rationed in D1's `sign_in_link_day` by
  `RationedSignInLink`, also 5 per address and 20 per network), 2/15 for the contact form and
  9/25 for daily emails.
- **Payments.** Stripe Checkout, the Customer Portal and one webhook (`/api/stripe/webhook`).
  Access changes only in the webhook, which re-reads the customer from Stripe and rewrites D1's
  `entitlement`; never grant anything on the success page. What is on sale is `billing`: tier
  name, currency, locale, tax code, and the monthly, annual and lifetime plans, each with
  `enabled` (`planOffers`, `BillingPolicy`). Prices are found by lookup key
  (`<lookupKeyPrefix>_monthly`, `_annual`, `_lifetime`); `npm run stripe:setup -w @arcadia/web`
  creates them. A plan off sale gets no pricing card and checkout refuses it; members already on
  it keep it. `seats: null` means no seat limit. Without `STRIPE_RESTRICTED_KEY` the billing
  routes say payments are not open. Only the billing routes import
  `@arcadia/infrastructure/stripe`. Prices are before tax; checkout turns on `automatic_tax` only
  when the `STRIPE_TAX` var is `on`, which must wait until Stripe Tax is set up for that mode.
- **Who gets what free.** On preview only the accounts in `PAID_ACCESS_ALLOWLIST` may pay or open
  paid content (`PaidAccessList`, `lib/billing.ts`). In production `COMP_PRO_ACCOUNTS` gives the
  listed sign-ins lifetime access with no Stripe row (`ComplimentaryBillingStore`). Entries are
  `google:<email>`, `email:<email>`, `github:<numeric id>`.
- **Paid lessons** are prerendered locked; for a member the browser fetches `/api/lessons/<id>`,
  which reads the body from the private files after the entitlement check.
- **Progress.** Guests keep it in localStorage; signed in, it syncs to D1's `lesson_progress`. A
  guest record merges into the account that signs in; one owned by another account is replaced.
  Prerendered pages ask for the session only when a sign-in hint exists, so guests cost nothing.
- **Habit loop.** A finished lesson earns 10 XP once, a first-attempt correct check 5, a reviewed
  card 1; level L starts at 50×L×(L−1) XP (`XpRules`, `LevelCurve`). XP lands on the learner's
  local day in `activity_day`. Streaks and freezes are worked out on every read, never stored
  (`StreakCalculator`). The daily review serves up to 20 due cards and 5 new ones, scheduled by
  FSRS (`ts-fsrs`) in `card_state`; a card's id is `<lessonId>#` and 8 hex digits of
  SHA-256(front), so editing its back keeps its history. An XP write that fails never fails the
  request it rides on.
- **Daily email.** An hourly Cron Trigger sends each learner one email in their local morning,
  only when cards are due or a streak is unkept (`DailyEmailPolicy`, `SendDailyEmails`), within
  the budget above and 40 a run. Every email carries a one-click unsubscribe (RFC 8058,
  `/api/email/unsubscribe`, an `ActionTokenSigner` token). Without `ACTION_TOKEN_SECRET` or a
  Brevo key nothing is sent. Every email is built by `EmailKit` with the site's brand
  (`brandOf(SITE)`): table layout, inline styles, no remote fonts or images, every text escaped.
  `npm run email:samples -w @arcadia/web -- --to <address>` sends all five with made-up data.
- **Quizzes.** `course.yaml` (`arcadia.course/v2`) holds a course's units and quizzes. Each
  reviewed quiz becomes one private file; the server serves a signed set without answers and
  scores it at once (`OpenQuiz`, `SubmitQuiz`): one scored attempt per rolling 24 hours, best kept.
  A course is graded (assessment, grade, certificate) only once every unit has a reviewed quiz
  (`isGradedCourse`).
- **Challenges, final assessment, grades and certificates.** The build writes a challenge bank
  and an exam bank per course from reviewed practice. The weekly challenge asks up to 10 checks
  from recent lessons; the final assessment unlocks with every lesson done and 3 challenges, the
  first at least 14 days old, one attempt a day. Sets are signed with `ActionTokenSigner`, never
  stored: the server grades exactly what it served. A course that declares `credits` needs 25
  reviewed exam items. The grade (`GradePolicy`): quizzes 45%, final 30%, challenges 15%, checks
  10%; a pass at 70% with nothing missing. A certificate is frozen at issue and verifiable at
  `/verify/<id>`.
- **Achievements** are derived on every read, never stored (`AchievementRules`); the browser
  remembers which it has celebrated. `canvas-confetti` loads by `import()`, never for reduced
  motion.
- **Usage alarms.** In production, the hourly trigger reads the account's free-plan meters and
  emails `ADMIN_NOTIFY_EMAIL` when one passes 70% (`UsagePolicy`, `CheckUsage`), plus a Monday
  report. It needs `SITE_ENV=production`, `ANALYTICS_API_TOKEN` (Account Analytics: Read only) and
  `CF_ACCOUNT_ID`. Counts only, never learners.
- **Podcast feeds.** Each narrated course is a private podcast per member
  (`/api/podcast/<book>/<token>.xml`), checked on every fetch (`PodcastAccess`); episodes redirect
  to ten-minute R2 links. Feeds say `itunes:block` and are never cached.
- **Search and AI answers.** `npm run content` writes `robots.txt`, `sitemap.xml`, `llms.txt`,
  link cards and the theme (`.content/theme.css`, `public/favicon.svg`), all gitignored.
  `robots.txt` refuses the training crawlers in `TRAINING_CRAWLERS` unless
  `crawlers.blockTraining` is false. A course whose `book.yaml` names an `original:` points its
  canonicals there. Unlisted courses, locked lessons and sessions stay out of the sitemap and
  `llms.txt`. A locked lesson's description is its outline, never its summary.
- **Legal pages** (`/terms`, `/privacy`, `/refunds`) are templates filled from `legal` and
  `billing`. Until `legal.reviewed` is true, each says at its top that it has not been reviewed.

## Workflow

- Conventional Commits. Pull requests target `develop` (the preview site); `main` is production.
- `develop` deploys to `PREVIEW_URL`, `main` to `SITE_URL` (GitHub repository variables), each
  followed by `scripts/smoke-test.sh`.
- Before a commit that touches content, run `npm run arcadia -- check`. A change to a route, a
  variable or a table updates its page in `docs/reference/` (`test/docs-reference.test.ts`).
