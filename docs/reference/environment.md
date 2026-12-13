# Environment reference

Every variable, secret, binding and build flag the code reads, where each one is set, and what
happens without it. `test/docs-reference.test.ts` fails when code reads a name this page does not
list, so a change that adds one must add it here.

Site settings that are not secret (the name, prices, categories, where private files live) are
not environment variables: they are in `arcadia.config.ts` at the repository root.

Who sets what: the operator runs every command that holds a real value (`wrangler secret put`,
`gh secret set`, `gh variable set`). Nothing secret is committed, printed or pasted into a chat.
Values for local development go in `apps/web/.dev.vars` (gitignored; copy
`apps/web/.dev.vars.example`).

Every external service is optional. Without its keys a feature switches itself off and says so:
no Stripe key, payments are not open; no Brevo key, no email sign-in links (in development they
print in the terminal); no Turnstile keys, the contact form stays closed; no analytics token, the
usage alarms stay off.

## Worker variables (`apps/web/wrangler.jsonc`, `vars`)

Public, committed, set per environment. Environments do not inherit vars: production is the top
level, preview is `env.preview`. After editing `wrangler.jsonc`, run `npx wrangler types` in
`apps/web`.

| Name                    | Local (`.dev.vars`)     | Preview                   | Production         | What it does                                                                                                                                                                            |
| ----------------------- | ----------------------- | ------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_ENV`              | `development`           | `preview`                 | `production`       | Which site this is. `development` prints magic links in the terminal instead of emailing them; never set it in production. Off production, every response gets `x-robots-tag: noindex`. |
| `AUTH_URL`              | `http://localhost:8787` | the preview address       | the site's address | Better Auth's base URL, and the origin the daily email links to.                                                                                                                        |
| `EMAIL_FROM`            | not needed              | set                       | set                | The sender of every email, e.g. `signin@courses.example.org`. Its domain must be authenticated in Brevo.                                                                                |
| `TURNSTILE_SITE_KEY`    | optional                | set                       | set                | The contact form's Turnstile widget (public). Empty keeps the form closed.                                                                                                              |
| `STRIPE_TAX`            | not needed              | `on` or empty             | `on` or empty      | `on` turns on Stripe Tax at Checkout. Set it only once that mode's Tax settings have the head office address and a registration showing as Collecting.                                  |
| `R2_BUCKET`             | not needed              | `arcadia-premium-preview` | `arcadia-premium`  | The private bucket's name, for the ten-minute audio links. Used only with `storage.privateFiles: 'r2'`.                                                                                 |
| `ADMIN_NOTIFY_EMAIL`    | not needed              | set                       | set                | Where the usage alarms go. Counts only, never a learner.                                                                                                                                |
| `PAID_ACCESS_ALLOWLIST` | not needed              | set                       | none               | Preview only: the accounts that may pay and open paid content (`google:<email>`, `email:<email>`, `github:<numeric id>`). Everyone else has no entitlement.                             |
| `COMP_PRO_ACCOUNTS`     | not needed              | none                      | optional           | Production only: the operator's own sign-ins, in the same format, get the paid tier for good with no Stripe row.                                                                        |

## Worker bindings (`apps/web/wrangler.jsonc`)

| Name      | What it is                                                                                                                                                                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB`      | The D1 database: `arcadia` in production, `arcadia-preview` on preview, a local SQLite copy in dev.                                                                                                                                                                                                        |
| `PREMIUM` | The private R2 bucket: premium lessons, answer keys, banks, quizzes and audio. Only with `storage.privateFiles: 'r2'` in `arcadia.config.ts`; `wrangler.jsonc` ships with its `r2_buckets` lines commented out. With the default `worker`, those files are bundled into the Worker and there is no bucket. |
| `ASSETS`  | The static build output (`dist/client`). Nothing premium is ever written there.                                                                                                                                                                                                                            |

## Worker secrets

Set with `npx wrangler secret put <NAME>` (add `--env preview` for preview). Local values go in
`.dev.vars`. Only `BETTER_AUTH_SECRET` is required.

| Name                                                            | Needed for                                                              | Without it                                                          |
| --------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                                            | sign-in sessions                                                        | Better Auth refuses to start.                                       |
| `ACTION_TOKEN_SECRET`                                           | signed quiz, challenge and final sets; unsubscribe links; podcast links | those routes answer that they are not open; no daily email is sent. |
| `STRIPE_RESTRICTED_KEY`                                         | Checkout and the Customer Portal (an `rk_` key)                         | the billing routes say payments are not open.                       |
| `STRIPE_WEBHOOK_SECRET`                                         | the Stripe webhook                                                      | the webhook refuses every event.                                    |
| `BREVO_API_KEY`                                                 | every email                                                             | no email is sent; sign-in links are not offered.                    |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                      | Sign in with Google                                                     | the button is not shown.                                            |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`                | Sign in with Microsoft                                                  | the button is not shown.                                            |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`                      | Sign in with GitHub                                                     | the button is not shown.                                            |
| `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET`, `APPLE_APP_BUNDLE_ID` | Sign in with Apple                                                      | the button is not shown.                                            |
| `TURNSTILE_SECRET_KEY`, `CONTACT_TO`                            | the contact form                                                        | the form stays closed.                                              |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`     | audio and the podcast feeds (ten-minute R2 links), `r2` mode only       | audio streams through the Worker from the binding instead.          |
| `ANALYTICS_API_TOKEN`, `CF_ACCOUNT_ID`                          | the usage alarms (Account Analytics: Read only)                         | the alarms stay off.                                                |

Passkeys need no secret.

## Build flags

Read while `vite build` runs and fixed into the build with `define`, because Cloudflare bindings
do not exist while pages prerender.

| Name                  | Set by                                   | What it does                                                                                                                            |
| --------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_ENV`      | `vinext-cloudflare deploy --env preview` | `preview` builds the preview site (`__PREVIEW_BUILD__`).                                                                                |
| `__PRIVATE_FILES__`   | `storage.privateFiles` in the config     | `worker` bundles the private files into the Worker; `r2` reads them from the `PREMIUM` bucket (`apps/web/lib/private-files.ts`).        |
| `WEB_ANALYTICS_TOKEN` | GitHub variable                          | Cloudflare Web Analytics on production builds only; a preview build never counts visits.                                                |
| `INDEXNOW_KEY`        | GitHub variable                          | The content build writes the key file; after a production deploy, changed URLs are sent to IndexNow. A bad key warns and sends nothing. |
| `ARCADIA_SHOW_DRAFTS` | your shell, `1`                          | Local previews only: the content build includes unreviewed practice. Never in CI.                                                       |

## GitHub Actions

Secrets of the `preview` and `production` environments (Settings → Environments), not
repository secrets. An environment secret wins over a repository secret of the same name.

| Name                    | What it is                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | Deploys, migrations, premium uploads and the R2 budget. Permissions: Workers Scripts Edit, D1 Edit, Account Settings Read, Account Analytics Read, and Workers Routes Edit on your zone; Workers R2 Storage Edit as well with `storage.privateFiles: 'r2'`. Account Resources must include the account below. |
| `CLOUDFLARE_ACCOUNT_ID` | The account that owns the Worker, D1 and R2.                                                                                                                                                                                                                                                                  |

Repository variables (Settings → Secrets and variables → Actions → Variables, or
`gh variable set`):

| Name                  | What it is                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `SITE_URL`            | The production address, e.g. `https://courses.example.org`. The production deploy and its smoke test use it.       |
| `PREVIEW_URL`         | The preview address, e.g. `https://preview.courses.example.org`. The preview deploy and its smoke test use it.     |
| `WEB_ANALYTICS_TOKEN` | Optional: the Cloudflare Web Analytics token, built into production only.                                          |
| `INDEXNOW_KEY`        | Optional: any 8-128 letters, digits or dashes, public by design. Unset, no key file is served and nothing is sent. |

## Scripts and the `arcadia` CLI

| Name                                        | Read by                                  | What it does                                                                                                                                                                           |
| ------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BREVO_API_KEY`                             | `npm run email:samples`                  | Sends the five sample emails. Never printed.                                                                                                                                           |
| `STRIPE_SETUP_KEY`                          | `npm run stripe:setup`                   | A key with Products and Prices write access; else `STRIPE_RESTRICTED_KEY` from `.dev.vars`. Live keys need `--live`.                                                                   |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` | `arcadia enrich`, `slides`, `coursework` | Used only with `--via api`. The default (Claude Code, `claude -p`) removes both from its environment so Claude Code uses its own login.                                                |
| `ARCADIA_ROOT_<NAME>`                       | the `arcadia` CLI                        | Where a catalog root lives on this machine, instead of `content/sources/roots.local.yaml`. `ARCADIA_ROOT_MY_DRIVE` is the `my-drive` root. Absolute paths never go in committed files. |
| `ARCADIA_DENYLIST`                          | `scripts/privacy-scan.mjs`               | A file outside the repository with one pattern per line that must never appear in the tree (or, with `--history`, in any commit). Unset, the scan says so and passes.                  |
| `SMOKE_EXPECT_INDEXABLE`                    | `scripts/smoke-test.sh`                  | `1` for production, which search engines may index; `0` for preview, which must tell them to stay away. Unset, that check is skipped.                                                  |
| `SMOKE_ATTEMPTS`, `SMOKE_DELAY`             | `scripts/smoke-test.sh`                  | How many times each check is tried (12) and the seconds between tries (10), for a fresh deploy that takes a moment to answer.                                                          |
