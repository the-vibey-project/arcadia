# Releasing

How a change travels from a branch to your production site, and what to do when a deploy goes
wrong. The examples use `courses.example.org` for production and `preview.courses.example.org`
for preview; put your own addresses in their place.

## Before the first deploy

`npm run setup` asks for your site's basics, writes them into `arcadia.config.ts` and
`apps/web/wrangler.jsonc`, and can create the two D1 databases. Beyond that, the deploy
workflows need:

- **Repository variables** (Settings → Secrets and variables → Actions → Variables):
  `SITE_URL` (`https://courses.example.org`) and `PREVIEW_URL`
  (`https://preview.courses.example.org`). The workflows smoke-test these addresses after
  each deploy. `SITE_URL` must match `origin` in `arcadia.config.ts`, and each must match its
  environment's `routes` and `AUTH_URL` in `apps/web/wrangler.jsonc`.
- **Environment secrets** `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in two GitHub
  environments, `preview` and `production` ([secrets](secrets.md)).
- **The D1 databases**, if setup did not create them: created once, with their ids pasted into
  `wrangler.jsonc`:

  ```bash
  cd apps/web
  npx wrangler d1 create arcadia
  npx wrangler d1 create arcadia-preview
  ```

- **Only with `storage.privateFiles: 'r2'`:** the buckets, and the `r2_buckets` lines in
  `wrangler.jsonc` uncommented. With the default `worker`, skip this; no R2 is needed.

  ```bash
  npx wrangler r2 bucket create arcadia-premium
  npx wrangler r2 bucket create arcadia-premium-preview
  ```

Every other secret is optional; see the [environment reference](../reference/environment.md).

## The path

1. **A pull request into `develop`.** CI (`.github/workflows/ci.yml`) runs the content build and
   every gate: lint, format, types, tests with coverage, the onion contracts, `npm audit`, the
   production build and the Worker size. The PR template asks which docs the change touched.
2. **Merged into `develop`: the preview deploy** (`deploy-preview.yml`, after CI passes on
   `develop`):
   1. apply D1 migrations to `arcadia-preview`;
   2. build the content, which also checks `arcadia.config.ts`;
   3. check the R2 budget (every bucket on the account under 8 GB together);
   4. upload changed private files to `arcadia-premium-preview` (with the default
      `storage.privateFiles: 'worker'` this step has nothing to upload and says so);
   5. build and deploy the Worker with `--env preview`;
   6. run `scripts/smoke-test.sh` against `PREVIEW_URL` with `SMOKE_EXPECT_INDEXABLE=0`, which
      also checks that preview tells search engines to stay away.
3. **Check the preview by hand** when the change is something a person sees: the page, the
   email (`npm run email:samples -w @arcadia/web -- --to you@example.org`), the paid path with an
   allow-listed account (`PAID_ACCESS_ALLOWLIST`).
4. **The release PR, `develop` → `main`.** Open it when preview is good:

   ```bash
   gh pr create --base main --head develop --title "release: <what is in it>"
   ```

   Its body lists what changed and anything the operator must do by hand (secrets, Stripe
   settings). The release PR also runs the browser tests (`browser.yml`: Playwright and axe on
   every page, then Lighthouse). Merge with a merge commit once CI and the browser tests are
   green; never rewrite `main`.

5. **Merged into `main`: the production deploy** (`deploy.yml`): the same steps against
   `arcadia` and `arcadia-premium`, the smoke test against `SITE_URL` with
   `SMOKE_EXPECT_INDEXABLE=1`, then IndexNow is told which URLs changed (only when the
   `INDEXNOW_KEY` variable is set).

Content changes take the same path: `import.yml` rebuilds `content/generated/` on pushes to
`develop` that touch `content/sources/` and opens a pull request with the result.

## Audio

Narrated audio is an `r2` feature: set `storage.privateFiles: 'r2'` first. The deploy workflows
do not narrate or upload audio. Run it on your own machine:

```bash
npm run arcadia -- audio <course>                       # narrate every lesson
npm run arcadia -- audio <course> --push preview        # upload to arcadia-premium-preview
npm run arcadia -- audio <course> --push production     # upload to arcadia-premium
```

A lesson takes its audiobook's stretch where the import aligned one. Otherwise it is narrated by
Kokoro (`tools/kokoro`, run through `uv`, with the voice in `narration.voice`). Kokoro runs on
MLX, so it needs a Mac with Apple silicon; elsewhere `arcadia audio` can only use audiobooks you
supply. A narration is remade only when its text changes.

## Why the order is safe

- **Migrations run first and only add**, so the old Worker keeps working against the new schema
  until the new one is live, and a code rollback never meets a missing column.
- **Private files upload before the Worker deploys** (in `r2` mode), so a new page never asks
  for a body that is not there yet. Uploads add and replace; nothing is deleted. In `worker`
  mode the files ship inside the Worker itself, so they cannot get out of step.
- **The smoke test runs after every deploy** and fails the workflow if any check fails.

## When a deploy fails

- **Failed before "Build and deploy":** nothing changed for visitors. Fix and push again.
- **Smoke test failed after the deploy:** look at the failing line in the workflow log, then
  decide:
  - **roll back the Worker** to the last good version, which takes seconds:

    ```bash
    cd apps/web
    npx wrangler deployments list            # production; add --env preview for preview
    npx wrangler rollback <version-id>       # the version before the bad one
    ```

  - or **fix forward** through `develop` and a new release PR.

- **A migration failed:** the deploy stops before the Worker changes. Read the error, check with
  `npx wrangler d1 migrations list arcadia --remote` which migrations were applied, fix the SQL
  in a new migration (never edit one already applied), and deploy again.

## Measuring after a release

CPU per route is recorded in ADR 0001. To measure again:

```bash
cd apps/web
npx wrangler tail --format json            # production; --env preview for preview
```

Every request's `cpuTime` is in the output; the free plan allows 10 ms.
