# @arcadia/web

This folder is the site itself: its pages, its API and the scripts that build and deploy it. Read this
before you change any of them.

The site is a [vinext](https://github.com/cloudflare/vinext) app, which is Next.js's App Router
running on Vite. It runs as one Cloudflare Worker, a small server program, on the free plan.

To see your changes as you make them, run this from the repository root:

```bash
npm run dev -w @arcadia/web
```

The first time, do the [setup steps](#run-it-locally) below.

## Where things are

- **`app/`:** pages and API routes. Every page is built ahead of time except `/verify/<id>`.
- **`components/`:** React components. Heavy browser code, such as Pyodide and confetti, loads only
  when needed, through `import()`.
- **`lib/`:** wiring. One module per feature builds its use case from adapters and bindings.
- **`scripts/`:** build and operator scripts, such as the content build, uploads and Stripe setup.
- **`worker/`:** the Worker's entry point. It builds Better Auth at startup, answers missing pages
  and runs the hourly job.
- **`test/`:** Vitest tests for `lib/`, `scripts/` and the wording of the pages.
- **`e2e/`:** browser tests, run with Playwright.

Database migrations live at the repository root, in [`migrations/`](../../migrations).

This app is also where the parts are put together. Only here are the D1, R2, Stripe, Better Auth
and Brevo adapters built for the site. They are then handed to the use cases in
`packages/application`.

## Run it locally

1. From the repository root, run `npm run setup`. It writes `apps/web/.dev.vars` with fresh
   secrets. To do it by hand, copy `.dev.vars.example` to `.dev.vars` and fill it in.
2. Create the local D1 database:

   ```bash
   npm run db:migrate:local -w @arcadia/web
   ```

3. Start the site in one of two ways:
   - `npm run dev -w @arcadia/web` starts the Vite dev server. It is the fastest for pages and
     components.
   - `npm run build -w @arcadia/web`, then `npm start -w @arcadia/web`, runs the built Worker on
     http://localhost:8787. This is the same code Cloudflare runs. So use it for sign-in, payments
     and anything that touches bindings, such as the database. Sign-in links print in that terminal.

Paid lessons and other private files are bundled into the Worker by default
(`storage.privateFiles: 'worker'`). If you set `'r2'`, fill the local bucket after each content
build:

```bash
npm run premium:publish -w @arcadia/web \
  -- --local
```

For local work, `SITE_ENV` is `development` and `AUTH_URL` is `http://localhost:8787`.
Every service key is optional. A feature whose key is missing switches itself off. The
[environment reference](../../docs/reference/environment.md) lists them all.

## After you change a config file

- **`lib/auth-options.ts`:** run `npm run db:auth-migration -w @arcadia/web` and commit the new
  migration. Better Auth refuses to start without its tables.
- **`wrangler.jsonc`:** run
  `npm run types -w @arcadia/web`.

## Scripts

Run each one from the repository root as `npm run <script> -w @arcadia/web`.

**Build and run**

- **`dev`:** builds the content, then starts the Vite dev server.
- **`build`:** builds the content, then the production site. It fails on any page that could not be
  built ahead of time. It also fails on a page without a title, a description, or a canonical
  address or `noindex` tag.
- **`start`:** runs the built Worker in `wrangler dev`. Local D1 and R2 data is kept in
  `.wrangler/state`.
- **`content`:** builds the catalog, lesson pages, premium lessons, question banks, search files and
  social cards. They go into `.content/` and `public/`.
- **`vendor`:** copies Pyodide into `public/` for the Python playground.
- **`types`:** regenerates the Worker's types from `wrangler.jsonc`.

**Database**

- **`db:migrate:local`, `db:migrate:preview`, `db:migrate:remote`:** apply migrations to the local,
  preview or production database.
- **`db:auth-migration`:** writes the migration that Better Auth's options need.

**Deploy**

- **`deploy`, `deploy:preview`:** build and deploy to production or preview. The deploy workflows run
  these. See [releasing](../../docs/runbooks/releasing.md).
- **`premium:publish`:** uploads changed private files to the bucket. Add `--local`, `--preview` or
  `--production`. It does nothing unless `storage.privateFiles` is `'r2'`.
- **`r2:budget`:** checks every R2 bucket on the account together against the 8 GB budget. It does
  nothing unless `storage.privateFiles` is `'r2'`.
- **`indexnow`:** sends the site's URLs to IndexNow, which tells search engines to look again. The
  production deploy runs it.

**Check the site**

- **`e2e`:** opens every page in the sitemap in a desktop and a mobile browser, with Playwright and
  the axe accessibility checker. Run `npm run build:web` first. It starts the site itself.
- **`lighthouse`:** scores a sample of pages with Lighthouse against the minimums in
  `lib/lighthouse-floors.ts`. Start the built site first with `npm start`.
- **`email:samples`:** sends one sample of each email to an address you give with `--to`, so you can
  check them in a real inbox.

**Payments**

- **`stripe:setup`:** creates or updates the products and prices the site sells in Stripe. Live mode
  needs `--live`.

## Rules that shape this app

- **Each request gets 10 ms of CPU time.** So pages are built ahead of time, Markdown is never
  compiled at runtime, and there are no passwords to hash. Heavy server code loads when the Worker
  starts, not during a request.
- **Nothing premium goes in `ASSETS`,** the public files. Paid lessons and answer keys are bundled
  into the Worker or kept in the private R2 bucket
  ([ADR 0014](../../docs/adr/0014-private-files-in-the-worker.md)). Audio is always in R2. The
  server checks what the learner may open before it serves any of them.
- **Never read bindings in page code that is built ahead of time.** They do not exist during the
  build. Use a build-time `define` instead.
- **Every site-specific word comes from `SITE`,** never from text typed into a page. `SITE` is in
  `lib/site.ts` and gets its values from `arcadia.config.ts`.

[AGENTS.md](../../AGENTS.md) has the full rules, and the [decision records](../../docs/adr/) say why.
