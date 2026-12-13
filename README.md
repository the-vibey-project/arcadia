# Arcadia

Your own course site, free to run. Arcadia turns your Markdown, DOCX, EPUB or LaTeX into short
lessons with practice checks, a daily review, quizzes, grades and certificates, and serves them
from Cloudflare's free plan for **$0 a month**. Take payments if you want to; leave them off if
you don't.

Named after Arcadia Planitia, a smooth, low plain on Mars with ice close beneath its surface:
flat, open ground to build on. MIT licensed.

## What you get

- **Courses from your own files.** Chapters become short lessons, each with a summary, slides
  and an outline. The first chapter of every course can be free and the rest paid, or all free.
- **Learning that sticks.** Practice checks graded on the server, a daily review scheduled by
  FSRS, streaks and XP, weekly challenges, multiple-choice quizzes, a final assessment, a course
  grade, and certificates anyone can verify.
- **Sign-in without passwords.** Passkeys, email links, and Google, Microsoft, GitHub or Apple.
- **Optional extras**, each on when its key is set:

  | Feature                           | Needs                                                              |
  | --------------------------------- | ------------------------------------------------------------------ |
  | Payments and subscriptions        | Stripe (`STRIPE_RESTRICTED_KEY`, `STRIPE_WEBHOOK_SECRET`)          |
  | Email sign-in and daily reminders | Brevo (`BREVO_API_KEY`), free for 300 emails a day                 |
  | Contact form                      | Cloudflare Turnstile (free) and an inbox (`CONTACT_TO`)            |
  | Narrated audio and podcast feeds  | An R2 bucket (free to 10 GB); Kokoro narration needs Apple silicon |
  | Drafted practice, slides, quizzes | Claude (Claude Code or an API key), on your machine only           |
  | Usage alarms                      | A read-only Cloudflare analytics token                             |

- **Fast and accessible.** Every page is prerendered; the build fails on a page without a title
  or description, and browser tests hold every page to WCAG 2.1 AA.

## Quick start

Needs Node 22 or later and a free Cloudflare account.

```bash
git clone https://github.com/the-vibey-project/arcadia.git my-courses
cd my-courses
npm ci
npm run setup
```

`npm run setup` asks for your site's name, address and legal names, writes them into
[`arcadia.config.ts`](arcadia.config.ts) and `apps/web/wrangler.jsonc`, can create your two
databases, and writes local settings with fresh secrets. Then try it:

```bash
npm run db:migrate:local -w @arcadia/web
npm run build -w @arcadia/web
npm start -w @arcadia/web
```

Open http://localhost:8787. Sign-in links print in that terminal. The site comes with two
sample courses: _Getting started with Arcadia_, which walks through everything here, and a
small unlisted demo used by the tests.

## Add your courses

1. List each source folder in [`content/sources/catalog.yaml`](content/sources/catalog.yaml).
   Arcadia reads only the folders listed there, and refuses folders that look personal (taxes,
   medical, legal and the like).
2. Describe each course in `content/sources/<course>/book.yaml`: its title, which chapters are
   free, and its category (one of `categories` in `arcadia.config.ts`).
3. Run `npm run arcadia -- check`, then `stage <course>` and `import <course>`.
4. Optionally draft practice checks, slides and quizzes with Claude
   (`enrich`, `slides`, `coursework`), then read and approve them on the review screen
   (`review`). Nothing drafted is published until you approve it.

The sample course's lessons explain each step in more detail.

## Make it yours

Everything that differs between two Arcadia sites is in [`arcadia.config.ts`](arcadia.config.ts):
name, wordmark, colours, categories, prices and plans, currency, the email budget, crawler
rules, and more. Each setting and its default is documented in
[`packages/domain/src/site/`](packages/domain/src/site/interfaces/site-config.interface.ts).
Leave a setting out and it keeps its default. The build checks the file and stops on a typo.

The terms, privacy and refunds pages are templates filled from your settings. They say so at
the top until you set `legal.reviewed: true`. Have someone qualified read them first.

## Deploy

Push to GitHub. `develop` deploys to your preview site and `main` to production, after the
gates pass. Set the repository variables `SITE_URL` and `PREVIEW_URL` and the secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then follow
[releasing](docs/runbooks/releasing.md) and [secrets](docs/runbooks/secrets.md). To take
payments, see the [Stripe go-live](docs/runbooks/stripe-go-live.md) runbook.

## Staying on the free plan

Workers give 100,000 requests and 10 ms of CPU per request a day; D1 gives 5 million row reads
and 100,000 writes a day; R2 gives 10 GB. Arcadia is built to fit: pages are prerendered, D1
reads are lean, the Worker stays under 2.8 MiB, and an optional hourly check emails you when a
meter passes 70%. Paid lessons are bundled into the Worker by default, so a small catalog needs
no R2 at all; set `storage.privateFiles: 'r2'` when it grows or when you add audio.

## How the code is laid out

An onion: dependencies point inward, and `npm run arch` enforces it.

```
packages/domain          rules and policies: pure TypeScript, no I/O, no clock
packages/application     use cases, and the ports they need (interfaces/*.interface.ts)
packages/infrastructure  adapters: D1, R2, Stripe, Better Auth, Brevo, readers, Claude
packages/platform        a TypeScript port of vibey-bootstrap's primitives
apps/web                 the site: vinext on Cloudflare Workers
apps/importer            the `arcadia` CLI that turns manuscripts into courses
content/                 the catalog, staged sources and generated lessons
docs/                    references, runbooks and decisions
```

`npm run gates` runs everything a change must pass: a secret scan, ESLint, Prettier, strict
TypeScript, tests at 100% coverage per package, the architecture rules, `npm audit`, the
production build and the Worker size limit.

## Documentation

| Where                                                            | What                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------ |
| [`AGENTS.md`](AGENTS.md)                                         | The rules every change follows, for people and agents. |
| [`CONTRIBUTING.md`](CONTRIBUTING.md)                             | How to propose a change.                               |
| [`docs/reference/environment.md`](docs/reference/environment.md) | Every variable, secret, binding and build flag.        |
| [`docs/reference/routes.md`](docs/reference/routes.md)           | Every API route and who may call it.                   |
| [`docs/reference/database.md`](docs/reference/database.md)       | Every D1 table.                                        |
| [`docs/runbooks/`](docs/runbooks/)                               | Releasing, secrets, and the Stripe go-live.            |
| [`docs/adr/`](docs/adr/)                                         | Decisions and why they were made.                      |
| [`SECURITY.md`](SECURITY.md)                                     | How to report a vulnerability.                         |

## License

[MIT](LICENSE). Your courses are yours: the license covers the code, not the content you add.
