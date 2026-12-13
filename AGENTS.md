# AGENTS.md

Canonical, vendor-neutral guidance for AI coding agents in this repository. `CLAUDE.md` and
`GEMINI.md` are symlinks to this file.

## What this is

**arcadia** (https://arcadia.example.com): courses built from an author's books and code, with a free tier and a Stripe Pro subscription, hosted for **$0/month** on
Cloudflare's free plan. The approved plan lives in `docs/plan.md`.

## Architecture: onion, enforced

```
packages/domain        pure TypeScript: no I/O, no Date.now(), no Math.random(), no third-party
packages/application   use cases + ports (interfaces/*.interface.ts); imports domain only
packages/infrastructure adapters: D1/Drizzle, Stripe, Better Auth, R2, readers, LLM (M1+)
packages/platform      TypeScript port of vibey-bootstrap primitives (a leaf)
apps/web               vinext app on Workers: presentation + composition root (ADR 0001)
apps/importer          `learn` CLI: the second composition root (M1)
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
  Auth while the Worker starts: startup has its own 1 s budget and is not billed to the request
  (cold auth requests went from 100-211 ms to 21-65 ms of CPU). Keep heavy imports out of routes
  that do not need them, as `lib/sign-in-config.ts` does for the sign-in methods list.
- **3 MiB compressed Worker.** Heavy client libraries (Pyodide, editors, confetti) are lazy chunks.
- **Nothing premium in `ASSETS`.** Premium lessons and audio live in the private R2 bucket and are
  served only after an entitlement check. Audio goes out via short-lived presigned R2 URLs.
- D1 queries fail past the daily free limits: keep reads lean and batch writes.

## Content: privacy and rights

- The importer reads **only** paths allow-listed in `content/sources/catalog.yaml`. Never crawl
  a private drive or `~/git`. Personal, legal, medical, financial and client folders are never staged.
- `RightsPolicy` (domain) is the single source of the KDP Select / ACX caps: while a book's text
  is `excerpt`, at most 10% of its words are published. Never bypass it.
- Importer workflow (`apps/importer`, the `learn` CLI):
  - `npm run arcadia -- check` validates `catalog.yaml` and every `book.yaml`, privacy guard included.
  - `npm run arcadia -- stage <book>` copies allow-listed manuscript files into
    `content/sources/<book>/manuscript/` and indexes the audiobook into `audio-index.json`.
    Catalog roots map to real folders in `content/sources/roots.local.yaml` (gitignored) or
    `ARCADIA_ROOT_<NAME>`; absolute paths never go in committed files. Audio files never enter git.
  - `npm run arcadia -- import <book>|--all` writes `content/generated/<book>/` (manifest + one
    Markdown file per lesson). `.github/workflows/import.yml` does this on push and opens a PR.
  - `npm run arcadia -- enrich <book>` drafts missing practice with Claude (`claude-opus-5-5` by
    default, `--model` to change). It prints the estimate and spends nothing without `--yes`;
    `--max-usd` caps a run (default $5, counted at list price) and it never makes a call whose
    worst case would pass the cap. Drafts land in `practice.yaml` with `reviewed: false`;
    `enrich-cache.json` makes re-runs free for unchanged lessons. By default it runs through
    Claude Code (`claude -p`, no tools, no settings or plugins) on Claude Code's own login
    (`claude auth login`); API keys in the shell are kept away from it. `--via api` uses the
    Anthropic API instead (`ANTHROPIC_API_KEY` or `ant auth login`). Either way a sign-in check
    runs before the first lesson. CI never drafts. Only `apps/importer` imports
    `@arcadia/infrastructure/enrich`, so neither the SDK nor this code reaches the Worker.
  - `npm run arcadia -- audio <book>` (`--push local|preview|production` to upload) narrates every
    lesson: the audiobook's stretch where the import aligned one, otherwise Kokoro
    (`tools/kokoro`, the portfolio essays' model and voice, run locally through `uv`; a narration
    is remade only when its text changes). Free and Pro lessons alike go to the private premium
    bucket (`arcadia-premium`, `arcadia-premium-preview` on preview); the media route links Pro audio
    only for Pro listeners.
  - `npm run arcadia -- slides <book>` drafts each lesson's slide deck the same way (same flags,
    estimate, cap and sign-in check; `slides.yaml`, `slides-cache.json`). `DeckPolicy` keeps a
    deck only when every `##` section has a slide, there is a slide per ~350 words, and every
    slide has 3 or 4 points. A reviewed deck replaces the slides the build makes from the text.
  - `npm run arcadia -- coursework <book>` drafts a book's units and multiple-choice quizzes with
    the same flags, estimate, cap and sign-in check as `enrich`. The first run drafts
    `content/sources/<book>/coursework-outline.yaml` (`arcadia.coursework-outline/v2`: 3 to 5
    units, one assignment each, no kind) and stops so the author can edit it; the next run drafts one
    quiz per outlined unit into `course.yaml` with `reviewed: false`, against that unit's lessons
    only. Caches: `coursework-outline-cache.json` and `quiz-cache.json`. `QuizPolicy` keeps a quiz
    with 6 to 12 questions, each with one right choice and a quote found verbatim in the unit's
    lessons, answers spread across positions, the right choice neither strictly the longest nor
    strictly the shortest in more than a third of the questions (`MAX_LENGTH_TELL_SHARE`), 0.25
    to 2 hours, and a scenario of at most 250 words. A re-run redrafts, and replaces, any
    unreviewed quiz that fails the current `QuizPolicy`; one that passes, and every reviewed quiz,
    is left alone and not priced. Drop a
    quiz on the review screen and re-run to redraft just that one. No quiz prompt may copy (case
    and spacing aside) a practice check of its unit's lessons, reviewed or not. Once `course.yaml`
    has a quiz, `arcadia check` fails, and the build grades nothing, while a quiz the outline asks
    for is missing from its week (one that failed twice, or was dropped).
  - `npm run arcadia -- approve <book>` approves every unreviewed practice entry, deck and quiz
    that still passes its policy (`QuizPolicy` for quizzes), and lists any it keeps unreviewed or
    has not drafted yet.
  - `npm run arcadia -- review <book>` serves a review screen on `http://127.0.0.1:4321/`
    (`--port` to change): the lesson beside each draft, and each quiz beside its unit (scenario,
    questions, the right choice marked, quotes), with Approve, Save edit and Drop. `QuizPolicy`
    checks a quiz on every approve and edit. It answers only its own page (Host check and a
    per-run token).
  - Readers: Markdown folders/files, and DOCX/EPUB/LaTeX/ODT/HTML via pandoc. PDF and Fountain
    readers are not built yet.

## Quality gates (all must pass: `npm run gates`)

1. `eslint`, with `eslint-plugin-security`
2. `prettier --check`
3. `tsc --strict`
4. vitest at **100% per-layer coverage** (floors guarded by `test/coverage-floors.test.ts`)
5. `depcruise` onion contracts
6. `npm audit` (high)
7. Worker size ≤ 2.8 MiB gzipped (`npm run build:web && npm run size`)
8. Every page prerenders: the build (deploys included) fails when vinext reports a page it
   could not prerender (`apps/web/lib/prerender-check.ts`). Never read Cloudflare bindings
   (`env`) in page or layout code that prerenders; use a build-time `define` instead.

Browser tests sit outside `npm run gates` (they need a served build): after `npm run build:web`,
`npm run e2e -w @arcadia/web` runs Playwright + axe (WCAG 2.1 AA) on every page in the sitemap,
the signed-in screens and the 404, desktop and mobile; with the build served (`npm start`),
`npm run lighthouse -w @arcadia/web` holds a sample of pages to `lib/lighthouse-floors.ts`.
`.github/workflows/browser.yml` runs both on release PRs into `main` and on demand.
Coverage floors: the four packages at 100%; `apps/web/lib` and `apps/importer/src` at what they
reached (`APP_FLOORS` in `vitest.config.ts`), raised as tests are added, never lowered.

## vibey-bootstrap port (`packages/platform`)

vibey-bootstrap is Python-only, so its primitives are ported here (a capability gap, stated in
each file header). `ActionTokenSigner` is **wire-compatible** with `vibey_bootstrap.tokens`; its
golden test vector was produced by the Python implementation. Keep it byte-identical.

## Local development (apps/web)

- Copy `apps/web/.dev.vars.example` to `.dev.vars` (gitignored) and fill in local values.
- `npm run db:migrate:local -w @arcadia/web`, then `npm run dev -w @arcadia/web`.
- Better Auth refuses to start without its tables. After changing `lib/auth-options.ts`, run
  `npm run db:auth-migration -w @arcadia/web` and commit the new `migrations/*.sql`.
- After editing `wrangler.jsonc`, rerun `npx wrangler types` in `apps/web`.
- Sign-in (M3): Google, Microsoft, GitHub and Apple each appear only once their keys are
  secrets; passkeys always; email links where `BREVO_API_KEY` is set and `EMAIL_FROM`'s domain
  is authenticated in Brevo (free plan: 300 emails a day). Locally, `.dev.vars` sets `SITE_ENV=development` (magic links print in
  the `npm start` terminal) and `AUTH_URL=http://localhost:8787`. Never set `development` in
  production.
- Sign-in links are rationed in D1 (`sign_in_link_day`, `RationedSignInLink`): 150 a day for
  the site, 5 per address, 20 per network, so they, the contact form (40) and the daily emails
  (108) stay inside Brevo's 300. Better Auth's own rate limit is switched on explicitly (it keys on `NODE_ENV`,
  which a Worker never sets). Only providers that verify every email are trusted for account
  linking (`TRUSTED_PROVIDERS`); never add Microsoft. Every response gets the headers in
  `lib/security-headers.ts`.
- `npm start` passes `--local-upstream localhost:8787`: without it, `wrangler dev` rewrites every
  request's URL and `Origin` to the production route's host, and Better Auth refuses sign-ins.
- Payments (M4): Stripe Checkout, the Customer Portal and one webhook (`/api/stripe/webhook`).
  Access changes only in the webhook, which re-reads the customer from Stripe and rewrites D1's
  `entitlement`; never grant anything on the success page. What is on sale is `billing` in
  `arcadia.config.ts` (`SITE.billing`): tier name, currency, locale, tax code, and the monthly,
  annual and lifetime plans, each with `enabled`. Prices are found by lookup key
  (`<lookupKeyPrefix>_monthly`, `_annual`, `_lifetime`, see `planOffers` and `BillingPolicy`):
  create them with `npm run stripe:setup -w @arcadia/web`. A plan off sale gets no pricing card
  and checkout refuses it; members already on it keep it. The lifetime plan is off by default;
  `seats: null` means no seat limit. Secrets: `STRIPE_RESTRICTED_KEY` (an
  `rk_` key) and `STRIPE_WEBHOOK_SECRET`; without the key the billing routes say payments are
  not open. Only the billing routes import `@arcadia/infrastructure/stripe`, so the Stripe SDK
  stays out of the lesson and media routes.
  Stripe Tax: prices are before tax (`tax_behavior: exclusive`) and both products carry
  `txcd_20060358` (written online courses); `npm run stripe:setup` applies both. Checkout turns on
  `automatic_tax` (and collects a billing address) only when the `STRIPE_TAX` var is `on` in
  `wrangler.jsonc`: set it only after that mode's Stripe Tax settings have the head office address
  and a registration shows as Collecting, or tax is silently zero.
- Preview is private for paid content: only the accounts in `PAID_ACCESS_ALLOWLIST`
  (`wrangler.jsonc`, preview vars: `google:<email>`, `email:<email>`, `github:<numeric id>`)
  may pay or open paid lessons, practice and audio there (`PaidAccessList`, `lib/billing.ts`).
  Everyone else on preview has no entitlement and checkout refuses them. Production is open.
- Complimentary Pro: production's `COMP_PRO_ACCOUNTS` var (same entry format) gives the site
  owner's own sign-ins lifetime Pro with no Stripe row (`ComplimentaryBillingStore`, applied
  only to the entitlement read); checkout tells them they already have Pro. Preview has none.
- Premium lessons: `npm run content` writes their bodies to `.content/premium` (never under
  `public/`); `npm run premium:publish -w @arcadia/web -- --local|--preview|--production` uploads
  what changed to the private bucket, and the deploy workflows do this before deploying. The
  page is prerendered locked; for a Pro member the browser fetches `/api/lessons/<id>`.
- Progress: guests keep it in localStorage; signed in, it syncs to D1's `lesson_progress`. A
  guest record merges into the account that signs in; a record owned by another account is
  replaced, never merged. Prerendered pages ask for the session only when a sign-in hint or the
  `?signed-in` marker exists, so guests cost no extra request.
- Habit loop (M5 Plan 4): finishing a lesson earns 10 XP (once per lesson), a first-attempt
  correct check 5, a reviewed card 1; level L starts at 50×L×(L−1) XP (`XpRules`, `LevelCurve`).
  XP lands on the learner's local day in D1's `activity_day` (time zone from the browser, in
  `learner`; an unknown zone counts as UTC). The streak and its freezes are worked out from those
  days on every read, never stored (`StreakCalculator`: one freeze to start, one per 7 streak
  days, at most 2, spent automatically on a missed day); a check alone earns XP but does not
  count the day. The daily review (`/review`, `/api/review`) serves up to 20 due cards and 5 new
  ones from finished lessons, scheduled by FSRS (`ts-fsrs`, FSRS-7) in D1's `card_state`. Cards
  come from one private bank per book (`cards/<book>.json` in the premium bucket, built from
  reviewed practice); a card's id is `<lessonId>#` and 8 hex digits of SHA-256(front), so editing
  its back keeps its history. Premium lessons' cards need Pro; losing Pro hides them and keeps
  their schedule. An XP write that fails never fails the request it rides on.
- Daily email (M5 Plan 5): an hourly Cron Trigger (`0 * * * *`, both environments; the account
  allows 5) sends each learner one email in their local morning (08:00-10:59, from
  `learner.timeZone`), only when cards are due or a streak is unkept (`DailyEmailPolicy`,
  `SendDailyEmails`, migration 0012). At most 108
  a UTC day (reserved in `daily_email_day` before sending; most recently active first) and 40 a
  run, one Brevo call each, because every email carries its own one-click unsubscribe
  (`List-Unsubscribe` + `List-Unsubscribe-Post`, RFC 8058; `/api/email/unsubscribe`, an
  `ActionTokenSigner` token signed with `ACTION_TOKEN_SECRET`, valid a year). Without that
  secret or a Brevo key nothing is sent. The account page has the switch. Every email is built by
  `EmailKit` (`packages/application/src/email`, M6): the approved design in
  `docs/superpowers/specs/email-mockups/`, table layout and inline styles, a solid colour under
  each gradient, no remote fonts or images, every text and link escaped. To see all five in a real
  inbox: `BREVO_API_KEY=… npm run email:samples -w @arcadia/web -- --to <address>
[--site preview|production]` (subjects start "[Sample]"; made-up data, no learner).

- Quiz assignments (M5 Plan 5; quizzes only since 2026-12-12): a book's
  `content/sources/<book>/course.yaml` is `arcadia.course/v2` and holds its units and
  multiple-choice quizzes only (a v1 file is refused). Each `reviewed: true` quiz publishes as one
  private file (`assignments/<id>.json` in the premium bucket, questions and answers together);
  the catalog lists titles and hours only. `/api/assignments/<book>/<slug>` (Pro) serves a signed
  set (`ActionTokenSigner`, action `quiz`), never the answers, and scores it at once on the
  server (`OpenQuiz`, `SubmitQuiz`): one scored attempt per rolling 24 hours, best score kept,
  the result in counts only. Attempts live in `assessment_attempt` as `quiz:<id>`; the first
  earns XP. A book becomes a graded course (assessment, grade, certificate) only once its
  `course.yaml` defines at least one quiz, every unit sets one, every one is reviewed and none
  its coursework outline asks for is missing (`isGradedCourse`); drafts alone grant nothing, and `arcadia check` names a unit left without a
  quiz while another unit has one. The essay and code grading tables from migration 0010 stay in D1, unused.

- Challenges, final assessment, grades and certificates (M5 Plan 6): the build writes two private
  banks per book from reviewed practice, `challenge/<book>.json` (checks, ids `<lessonId>#<n>` as
  in `check_attempt`) and `exam/<book>.json` (exam items, `<lessonId>#e<n>`), uploaded with the
  premium files. The weekly challenge (`/challenge`) asks up to 10 checks (at least 5) from lessons
  finished in the last 28 days and from finished books still short of 3 challenges, one scored attempt per ISO week of the learner's local day, and
  counts toward every book it drew on. The final assessment (`/courses/<book>/assessment`, Pro)
  unlocks with every lesson done and 3 such challenges, the first at least 14 days old (server
  time); up to 40 exam items, one attempt a day
  (checked and written in one D1 statement), best score kept; the result shows counts, never answers. The set served is signed with
  `ActionTokenSigner` (`ACTION_TOKEN_SECRET`, actions `challenge` and `final`), never stored: the
  server grades exactly what it served. A book that declares `credits` needs 25 reviewed exam
  items or `arcadia check` fails. The course grade (`GradePolicy`): assignments (quizzes) 45%,
  hours-weighted best, final 30%, challenges 15%, checks 10%; a pass at 70% with nothing missing. A
  passing learner claims a certificate with the name to print (one per learner and book, frozen
  at issue; `/verify/<id>`, public, one D1 read). Tables: migration 0013.

- Achievements and the progress panel (M5 Plan 7): twelve achievements (`ACHIEVEMENTS`,
  `AchievementRules` in the domain) are derived on every read from `lesson_progress`,
  `activity_day` (the best streak, freezes applied, and its `reviews`),
  `assessment_attempt` and `certificate`: never stored, no table (`/api/achievements`, three D1
  reads). The browser remembers which it has celebrated (`localStorage`
  `arcadia:achievements:<userId>`): a device that has seen none records them silently. The
  celebration fetches after a `HABIT_CHANGED` that may have earned one; a page-load sync
  (`habitChanged('sync')`) fetches only to take a device's first baseline, and `canvas-confetti` loads by `import()`,
  never for reduced motion. `/account` shows level, streak, achievements, and each started
  course's grade and certificate (one `/api/grade/<book>` each). The M5 exit
  test is `docs/m5-exit-test.md`; `npm run exit-test:seed -w @arcadia/web -- --email <address>`
  writes the preview seed SQL (gitignored `.exit-test/`) for the operator to run.

- Usage alarms (M6): the production Worker's hourly Cron Trigger reads the Cloudflare account's
  free-plan meters (Worker requests, D1 rows read and written, Workers AI neurons, R2 storage;
  shared by preview and production) from the GraphQL Analytics API and emails `ADMIN_NOTIFY_EMAIL`
  when one passes 70% (`UsagePolicy`, `CheckUsage`), once per meter per UTC day, plus a Monday
  report of the week's busiest days (`notice_log` kinds `usage:<meter>`, `usage:weekly`). It runs
  only with `SITE_ENV=production` and the secrets `ANALYTICS_API_TOKEN` (Account Analytics: Read
  only) and `CF_ACCOUNT_ID`. Counts only, never learners. Nothing spends Workers AI neurons
  since essay grading went; the meter stays in case something does again.

- Pro podcast feed (M6): each narrated course is a private podcast, one feed per course
  (`/api/podcast/<book>/<token>.xml`). `npm run content` writes the templates to
  `.content/podcast.json` (token and site address as `@@TOKEN@@` and `@@ORIGIN@@`, no lesson
  text) and a 3000 px JPEG cover per course to `public/podcast/` (`sharp`, build time only). The
  token is an `ActionTokenSigner` token (action `podcast`, `{ sub, v }`, issued as at 2026-01-01
  so a link is stable); every feed and episode fetch checks it, `learner.podcastVersion`
  (migration 0014) and Pro (`PodcastAccess`). Episodes redirect to ten-minute R2 links
  (`lib/media-answer.ts`, shared with the lesson player). `/account` lists the links; "Reset my
  podcast links" bumps the version. Feeds say `itunes:block` and are never cached.

- Search and AI answers (M6, `docs/superpowers/specs/2026-12-12-seo-leo-design.md`): `npm run
content` writes `public/robots.txt`, `sitemap.xml`, `llms.txt` and a 1200×630 card per listed
  course (`public/og/`, all gitignored; `scripts/search-files.ts`, `scripts/og-card.ts`), always
  naming production. `robots.txt` refuses the training crawlers in `TRAINING_CRAWLERS` (domain,
  `SearchText`) and keeps everyone out of `/api/` only; answer and search bots stay allowed.
  Essays credit the portfolio and the two docs courses their GitHub pages as canonical
  (`original:` in `book.yaml`; an essay is matched by its front-matter title and the build fails
  unless that is exactly one file; after retitling an essay, run `arcadia stage` and
  `arcadia import` for its book so the lesson title follows, and keep every essay's title unique).
  Those, locked lessons and sessions, and `learn-demo` stay out of the sitemap and `llms.txt`.
  Every page's title, description, canonical, card and noindex come from `lib/seo.ts` (the
  static pages' descriptions are in `lib/static-pages.ts`); a locked lesson's description is its
  outline, never its summary. The build fails when a prerendered page
  lacks a title, a description, or a canonical or noindex (`lib/seo-check.ts`). The optional
  `book:` block in `book.yaml` (isbn, amazonUrl, published, blurb) feeds the course's `Book`
  markup: nothing is said about a book that it does not state.

## Workflow

- Conventional Commits with the Made-With trailer. PRs target `develop` (preview); `main` is production.
- `develop` deploys to `preview.arcadia…`, `main` to production, each followed by `scripts/smoke-test.sh`.
