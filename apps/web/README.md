# @arcadia/web

The site: a [vinext](https://github.com/cloudflare/vinext) app (Next.js's App Router on Vite) that
runs as one Cloudflare Worker on the free plan. It is also the composition root: the only place
that builds D1, R2, Stripe, Better Auth and Brevo adapters and hands them to the use cases in
`packages/application`.

## Layout

```
app/          pages and API routes (App Router). Every page is prerendered except /verify/<id>.
components/   React components; heavy client code (Pyodide, confetti) loads by import().
lib/          wiring: one module per feature builds its use case from adapters and bindings
scripts/      build-time and operator scripts (content build, uploads, Stripe setup, samples)
worker/       the Worker entry: builds Better Auth at startup, answers missing pages, runs cron
test/         Vitest tests for lib/, scripts/ and the pages' copy
migrations    live at the repository root (../../migrations)
```

## Local development

1. `cp .dev.vars.example .dev.vars` and fill it in. `SITE_ENV=development` and
   `AUTH_URL=http://localhost:8787` are the local values; every secret is optional and switches
   its feature off when missing ([environment reference](../../docs/reference/environment.md)).
2. `npm run db:migrate:local -w @arcadia/web` creates the local D1 database.
3. Either:
   - `npm run dev -w @arcadia/web`: the Vite dev server, fastest for pages and components; or
   - `npm run build -w @arcadia/web` then `npm start -w @arcadia/web`: the built Worker in
     `wrangler dev` on http://localhost:8787, the same code Cloudflare runs. Sign-in links print
     in this terminal. Use this for auth, payments and anything touching bindings.
4. Premium lessons are read from the local bucket: `npm run premium:publish -w @arcadia/web --
--local` after a content build.

Better Auth refuses to start without its tables: after changing `lib/auth-options.ts`, run
`npm run db:auth-migration -w @arcadia/web` and commit the new migration. After editing
`wrangler.jsonc`, run `npx wrangler types`.

## Scripts

| Script                                                        | What it does                                                                                                                                                |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`                                                         | Content build, then the Vite dev server.                                                                                                                    |
| `build`                                                       | Content build, then the production build: prerenders every page and fails on any it could not prerender, or that lacks its title, description or canonical. |
| `start`                                                       | The built Worker in `wrangler dev`, with local D1 and R2 state in `.wrangler/state`.                                                                        |
| `content`                                                     | Builds the catalog, lesson pages, premium bodies, banks, search files and social cards into `.content/` and `public/`.                                      |
| `vendor`                                                      | Copies Pyodide into `public/` for the Python playground.                                                                                                    |
| `deploy`, `deploy:preview`                                    | Build and deploy to production or preview. The deploy workflows run these; see [releasing](../../docs/runbooks/releasing.md).                               |
| `db:migrate:local`, `db:migrate:preview`, `db:migrate:remote` | Apply D1 migrations locally, on preview, or in production.                                                                                                  |
| `db:auth-migration`                                           | Writes the migration Better Auth's options need.                                                                                                            |
| `premium:publish`                                             | Uploads changed premium files to the private bucket (`--local`, `--preview`, `--production`).                                                               |
| `r2:budget`                                                   | Every R2 bucket on the account together, against the 8 GB budget.                                                                                           |
| `e2e`                                                         | Playwright + axe on every page in the sitemap, desktop and mobile, against the build (`npm run build:web` first; it starts `npm start` itself).             |
| `lighthouse`                                                  | Lighthouse on a sample of pages against `lib/lighthouse-floors.ts`, with the build served (`npm start`).                                                    |
| `stripe:setup`                                                | Creates or updates the Stripe products and prices the site sells (`--live` for live mode).                                                                  |
| `email:samples`                                               | Sends one sample of each email to an address, to check them in real inboxes.                                                                                |
| `exit-test:seed`                                              | Writes the seed SQL for the M5 exit test on preview.                                                                                                        |
| `indexnow`                                                    | Sends changed URLs to IndexNow after a production deploy.                                                                                                   |

## Rules that shape this app

- **10 ms of CPU per request.** Pages are prerendered; no Markdown is compiled at runtime; there
  are no passwords to hash. Heavy server code loads when the Worker starts, not in a request.
- **Nothing premium in `ASSETS`.** Premium lessons, answer keys and audio live in the private R2
  bucket and are served only after an entitlement check.
- **Never read bindings in page code that prerenders.** Use a build-time `define` instead.

[`AGENTS.md`](../../AGENTS.md) has the full rules; [`docs/adr/`](../../docs/adr/) has why.
