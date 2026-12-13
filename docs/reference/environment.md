# Environment reference

Every variable, secret, binding and build flag the code reads, where each one is set, and what
happens without it. `test/docs-reference.test.ts` fails when code reads a name this page does not
list, so a change that adds one must add it here.

Who sets what: the operator runs every command that holds a real value (`wrangler secret put`,
`gh secret set`, `gh variable set`). Nothing secret is committed, printed or pasted into a chat.
Values for local development go in `apps/web/.dev.vars` (gitignored; copy
`apps/web/.dev.vars.example`).

## Worker variables (`apps/web/wrangler.jsonc`, `vars`)

Public, committed, set per environment. Environments do not inherit vars: production is the top
level, preview is `env.preview`. After editing `wrangler.jsonc`, run `npx wrangler types` in
`apps/web`.

| Name                    | Local (`.dev.vars`)     | Preview                 | Production         | What it does                                                                                                                                                                            |
| ----------------------- | ----------------------- | ----------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_ENV`              | `development`           | `preview`               | `production`       | Which site this is. `development` prints magic links in the terminal instead of emailing them; never set it in production. Off production, every response gets `x-robots-tag: noindex`. |
| `AUTH_URL`              | `http://localhost:8787` | the preview address     | the site's address | Better Auth's base URL, and the origin the daily email links to.                                                                                                                        |
| `EMAIL_FROM`            | not needed              | set                     | set                | The sender of every email. Its domain must be authenticated in Brevo.                                                                                                                   |
| `TURNSTILE_SITE_KEY`    | optional                | set                     | set                | The contact form's Turnstile widget (public). Empty keeps the form closed.                                                                                                              |
| `STRIPE_TAX`            | not needed              | `on`                    | `on`               | `on` turns on Stripe Tax at Checkout. Set it only once that mode's Tax settings have the head office address and a registration showing as Collecting.                                  |
| `R2_BUCKET`             | not needed              | `arcadia-premium-preview` | `arcadia-premium`    | The private bucket's name, for the ten-minute audio links.                                                                                                                              |
| `ADMIN_NOTIFY_EMAIL`    | not needed              | set                     | set                | Where the usage alarms go. Counts only, never a learner.                                                                                                                                |
| `PAID_ACCESS_ALLOWLIST` | not needed              | set                     | none               | Preview only: the accounts that may pay and open paid content (`google:<email>`, `email:<email>`, `github:<numeric id>`). Everyone else has no entitlement.                             |
| `COMP_PRO_ACCOUNTS`     | not needed              | none                    | set                | Production only: the site owner's sign-ins, in the same format, get lifetime Pro with no Stripe row.                                                                                    |

## Worker bindings (`apps/web/wrangler.jsonc`)

| Name      | What it is                                                                                      |
| --------- | ----------------------------------------------------------------------------------------------- |
| `DB`      | The D1 database: `learn` in production, `arcadia-preview` on preview, a local SQLite copy in dev. |
| `PREMIUM` | The private R2 bucket: premium lessons, answer keys, banks, quizzes and audio.                  |
| `ASSETS`  | The static build output (`dist/client`). Nothing premium is ever written there.                 |

## Worker secrets

Set with `npx wrangler secret put <NAME>` (add `--env preview` for preview). Local values go in
`.dev.vars`.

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
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`     | audio and the podcast feeds (ten-minute R2 links)                       | no audio links are made.                                            |
| `ANALYTICS_API_TOKEN`, `CF_ACCOUNT_ID`                          | the usage alarms (Account Analytics: Read only)                         | the alarms stay off.                                                |

Passkeys need no secret.

## Build flags

Read while `vite build` runs and fixed into the build with `define`, because Cloudflare bindings
do not exist while pages prerender.

| Name                  | Set by                                   | What it does                                                                                                                            |
| --------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_ENV`      | `vinext-cloudflare deploy --env preview` | `preview` builds the preview site (`__PREVIEW_BUILD__`).                                                                                |
| `FOUNDING_MEMBER`     | GitHub variable                          | `on` shows the Founding Member pass on `/pricing` and lets checkout sell it. Off unless set.                                            |
| `WEB_ANALYTICS_TOKEN` | GitHub variable                          | Cloudflare Web Analytics on production builds only; a preview build never counts visits.                                                |
| `INDEXNOW_KEY`        | GitHub variable                          | The content build writes the key file; after a production deploy, changed URLs are sent to IndexNow. A bad key warns and sends nothing. |
| `LEARN_SHOW_DRAFTS`   | your shell, `1`                          | Local previews only: the content build includes unreviewed practice. Never in CI.                                                       |

## GitHub Actions

Set as secrets of the `preview` and `production` environments (Settings → Environments), not as
repository secrets.

| Name                    | What it is                                                                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | Deploys, migrations, premium uploads and the R2 budget. Permissions: Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Account Settings Read, Account Analytics Read, and Workers Routes Edit on the zone. |
| `CLOUDFLARE_ACCOUNT_ID` | The account that owns the Worker, D1 and R2.                                                                                                                                                                     |

The build flags above that say "GitHub variable" are repository variables (`gh variable set`).

## Scripts and the `learn` CLI

| Name                                        | Read by                                | What it does                                                                                                                                                                                 |
| ------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BREVO_API_KEY`                             | `npm run email:samples`                | Sends the five sample emails. Never printed.                                                                                                                                                 |
| `STRIPE_SETUP_KEY`                          | `npm run stripe:setup`                 | A key with Products and Prices write access; else `STRIPE_RESTRICTED_KEY` from `.dev.vars`. Live keys need `--live`.                                                                         |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` | `arcadia enrich`, `slides`, `coursework` | Used only with `--via api`. The default (Claude Code, `claude -p`) removes both from its environment so Claude Code uses its own login.                                                      |
| `ARCADIA_ROOT_<NAME>`                         | the `learn` CLI                        | Where a catalog root lives on this machine, instead of `content/sources/roots.local.yaml`. `ARCADIA_ROOT_PRIVATE_DRIVE` is the `private-drive` root. Absolute paths never go in committed files. |
