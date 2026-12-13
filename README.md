# arcadia

Arcadia: free, self-hosted courses on Cloudflare's free plan, at
**https://arcadia.example.com**: a free first chapter of every course, and a
Stripe Pro subscription for the rest, with slides, practice checks, narration, a daily review,
weekly quizzes, a final assessment, grades and certificates. It runs for **$0 a month** on
Cloudflare's free plan.

This repository is private: its history holds the full manuscripts.

## How the code is laid out

An onion: dependencies point inward, and `npm run arch` (dependency-cruiser) enforces it.

```
packages/domain          pure TypeScript: rules and policies; no I/O, no clock, no randomness
packages/application     use cases, and the ports they need (interfaces/*.interface.ts)
packages/infrastructure  adapters: D1, R2, Stripe, Better Auth, Brevo, readers, Claude
packages/platform        a TypeScript port of vibey-bootstrap's primitives (a leaf)
apps/web                 the site: vinext on Cloudflare Workers, and its composition root
apps/importer            the `learn` CLI that turns manuscripts into courses
content/                 the catalog, staged sources and generated lessons
docs/                    the plan, references, runbooks and decisions
```

Classes sit behind interfaces (`x.ts` beside `interfaces/x.interface.ts`); callers take the
interface and tests pass doubles. Only the two composition roots build concrete adapters.

## Run it locally

Needs Node 22 or later.

```bash
npm ci
cp apps/web/.dev.vars.example apps/web/.dev.vars   # then fill in local values
npm run db:migrate:local -w @arcadia/web
npm run dev -w @arcadia/web                          # vite dev server
```

To run the built Worker the way Cloudflare does, `npm run build -w @arcadia/web` then
`npm start -w @arcadia/web` (http://localhost:8787). With `SITE_ENV=development`, sign-in links
print in that terminal instead of being emailed. [`apps/web/README.md`](apps/web/README.md) has
the rest.

## Quality gates

`npm run gates` must pass before anything merges: ESLint (with the security plugin), Prettier,
`tsc --strict`, Vitest at 100% coverage per package, the onion contracts, `npm audit` at high,
the production build (every page must prerender and carry its title, description and canonical),
and a gzipped Worker under 2.8 MiB.

## Content

The `learn` CLI reads only the folders allow-listed in `content/sources/catalog.yaml`:
`npm run arcadia -- check`, then `stage`, `import`, `enrich`, `slides`, `coursework`, `review`,
`approve` and `audio`. [`AGENTS.md`](AGENTS.md) describes each command and its rules.

## Branches and deploys

Pull requests target `develop`, which deploys to the preview site; `main` is production. Each
deploy applies D1 migrations, checks the R2 budget, uploads premium content, deploys the Worker
and runs `scripts/smoke-test.sh`. See [releasing](docs/runbooks/releasing.md).

## Documentation

| Where                                                            | What                                                                 |
| ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| [`AGENTS.md`](AGENTS.md)                                         | The rules every change follows (for people and coding agents alike). |
| [`docs/plan.md`](docs/plan.md)                                   | The approved plan and milestones.                                    |
| [`docs/reference/environment.md`](docs/reference/environment.md) | Every variable, secret, binding and build flag.                      |
| [`docs/reference/routes.md`](docs/reference/routes.md)           | Every API route, who may call it, and its caching.                   |
| [`docs/reference/database.md`](docs/reference/database.md)       | Every D1 table and migration.                                        |
| [`docs/runbooks/`](docs/runbooks/)                               | Releasing, secrets, and the Stripe go-live.                          |
| [`docs/adr/`](docs/adr/)                                         | Decisions and why they were made.                                    |
| [`docs/m5-exit-test.md`](docs/m5-exit-test.md)                   | The by-hand test of the learning loop on preview.                    |
| [`docs/superpowers/`](docs/superpowers/)                         | Design specs and implementation plans, one pair per feature.         |
