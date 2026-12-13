# Secrets and variables

How to set, check and rotate every secret of your Arcadia site. What each one does, per
environment, is in the [environment reference](../reference/environment.md).

**The operator runs every command here.** A secret is typed into the prompt the command opens,
never passed on the command line (it would land in shell history), never committed, and never
pasted into a chat with a coding agent.

## What a site needs

Only `BETTER_AUTH_SECRET` is required. Every other secret turns a feature on, and the site
works without it:

| Feature                                       | Secrets                                                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------- |
| Signed quizzes, unsubscribe and podcast links | `ACTION_TOKEN_SECRET`                                                                  |
| Payments                                      | `STRIPE_RESTRICTED_KEY`, `STRIPE_WEBHOOK_SECRET`                                       |
| Email (sign-in links, daily email, alarms)    | `BREVO_API_KEY`                                                                        |
| Sign in with Google, Microsoft, GitHub, Apple | each provider's `*_CLIENT_ID` and `*_CLIENT_SECRET` (Apple also `APPLE_APP_BUNDLE_ID`) |
| Contact form                                  | `TURNSTILE_SECRET_KEY`, `CONTACT_TO`                                                   |
| Ten-minute audio links (`r2` mode)            | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`                            |
| Usage alarms (production)                     | `ANALYTICS_API_TOKEN`, `CF_ACCOUNT_ID`                                                 |

In `apps/web`, make the two random secrets with `openssl rand -base64 32`, piped straight into
Wrangler so the value never appears on screen or in shell history:

```bash
openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET
openssl rand -base64 32 | npx wrangler secret put ACTION_TOKEN_SECRET
```

For local development, `npm run setup` writes fresh ones into `apps/web/.dev.vars`.

## Worker secrets

```bash
cd apps/web
npx wrangler secret put <NAME>                  # production
npx wrangler secret put <NAME> --env preview    # preview
npx wrangler secret list                        # names only, never values
npx wrangler secret delete <NAME>               # one that is no longer read
```

A new secret takes effect on the next request; no deploy is needed. Local values go in
`apps/web/.dev.vars` (gitignored). After adding a secret name locally, `npx wrangler types`
picks it up from `.dev.vars`; check the generated `worker-configuration.d.ts` lists names only.

## GitHub

```bash
gh secret set CLOUDFLARE_API_TOKEN --env production    # and --env preview
gh secret set CLOUDFLARE_ACCOUNT_ID --env production   # and --env preview
gh variable set SITE_URL --body https://courses.example.org
gh variable set PREVIEW_URL --body https://preview.courses.example.org
gh variable set WEB_ANALYTICS_TOKEN                     # optional
gh variable set INDEXNOW_KEY                            # optional
```

`SITE_URL` and `PREVIEW_URL` are repository variables, not secrets: the deploy workflows
smoke-test these addresses. Environment secrets win over repository secrets of the same name.
The Cloudflare token's permissions are listed in the environment reference.

## Rotating

Rotate a secret when it may have leaked, when someone who saw it leaves, or yearly. Each one has
a different cost:

| Secret                                     | What rotating it does                                                                                                                                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                       | Signs everyone out. Accounts, passkeys and progress are kept.                                                                                                                                                   |
| `ACTION_TOKEN_SECRET`                      | Every podcast feed link stops working (learners copy new ones from `/account`), unsubscribe links in emails already sent stop working, and any quiz, challenge or final set open in a browser must be reopened. |
| `STRIPE_RESTRICTED_KEY`                    | Create a new restricted key in Stripe, put it, then delete the old key in Stripe.                                                                                                                               |
| `STRIPE_WEBHOOK_SECRET`                    | Roll the endpoint's signing secret in Stripe (it can keep the old one valid for a while), then put the new one.                                                                                                 |
| `BREVO_API_KEY`                            | Create a new key in Brevo, put it, then delete the old one.                                                                                                                                                     |
| OAuth client secrets                       | Add a new secret at the provider, put it, then remove the old one there. Learners stay signed in.                                                                                                               |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Create a new R2 API token (Object Read only, this account's buckets), put both, then delete the old token. Links already issued expire within ten minutes.                                                      |
| `TURNSTILE_SECRET_KEY`                     | Rotate in the Turnstile dashboard, then put it.                                                                                                                                                                 |
| `ANALYTICS_API_TOKEN`                      | Create a new token with Account Analytics: Read only, put it, delete the old one.                                                                                                                               |
| `CLOUDFLARE_API_TOKEN`                     | Create a new token with the same permissions, set it in both GitHub environments, delete the old one.                                                                                                           |

## Checking

- `npx wrangler secret list` (and `--env preview`) shows which names are set.
- The site tells you what is missing: the sign-in page offers only the methods whose keys are
  set, `/api/contact` says whether the form is open, the billing routes say when payments are
  not open, and `/api/health` reports D1.
