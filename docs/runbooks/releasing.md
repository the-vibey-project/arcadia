# Releasing

How a change travels from a branch to production, and what to do when a deploy goes wrong.

## The path

1. **A pull request into `develop`.** CI (`.github/workflows/ci.yml`) runs the content build and
   every gate: lint, format, types, tests with coverage, the onion contracts, `npm audit`, the
   production build and the Worker size. The PR template asks which docs the change touched.
2. **Merged into `develop`: the preview deploy** (`deploy-preview.yml`, after CI passes on
   `develop`):
   1. apply D1 migrations to `arcadia-preview`;
   2. check the R2 budget (every bucket under 8 GB together);
   3. build the content and upload changed premium files to `arcadia-premium-preview`;
   4. build and deploy the Worker with `--env preview`;
   5. run `scripts/smoke-test.sh` against https://preview.arcadia.example.com.
3. **Check the preview by hand** when the change is something a person sees: the page, the
   email (`npm run email:samples -w @arcadia/web -- --to <you>`), the paid path with an
   allow-listed account. `docs/m5-exit-test.md` is the full learning-loop test.
4. **The release PR, `develop` → `main`.** Open it when preview is good:

   ```bash
   gh pr create --base main --head develop --title "release: <what is in it>"
   ```

   Its body lists what changed and anything the operator must do by hand (secrets, Stripe settings).
   The release PR also runs the browser tests (`browser.yml`: Playwright + axe on every page,
   then Lighthouse). Merge with a merge commit once CI and the browser tests are green; never
   rewrite `main`.

5. **Merged into `main`: the production deploy** (`deploy.yml`): the same steps against `learn`
   and `arcadia-premium`, the smoke test against production, then IndexNow is told which URLs
   changed (only when the `INDEXNOW_KEY` variable is set).

Content changes take the same path: `import.yml` rebuilds `content/generated/` on pushes to
`develop` and opens a pull request with the result.

## Why the order is safe

- **Migrations run first and only add**, so the old Worker keeps working against the new schema
  until the new one is live, and a code rollback never meets a missing column.
- **Premium files upload before the Worker deploys**, so a new page never asks for a body that
  is not there yet. Uploads add and replace; nothing is deleted.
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
  `npx wrangler d1 migrations list learn --remote` which migrations were applied, fix the SQL in
  a new migration (never edit one already applied), and deploy again.

## Measuring after a release

CPU per route is recorded in ADR 0001. To measure again:

```bash
cd apps/web
npx wrangler tail --format json            # production; --env preview for preview
```

Every request's `cpuTime` is in the output; the free plan allows 10 ms.
