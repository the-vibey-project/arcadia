# Arcadia

You have a book, a manual or a set of notes, and you want people to learn from it. You also want
the site to be yours, without a monthly hosting bill.

**Arcadia is a free, open-source course site that you run yourself.** It turns your files into
short lessons and serves them from Cloudflare's free plan for **$0 a month**.

It is for authors and teachers who can use a terminal, or who know someone who can. To try it on
your own machine, you need Node 22 or later:

```bash
git clone https://github.com/the-vibey-project/arcadia.git \
  my-courses
cd my-courses
npm ci
npm run setup
```

When setup asks to create databases on Cloudflare, say no for a local trial.
[Quick start](#quick-start) has the next three commands.

## What you get

**Courses from your own files.** Arcadia reads Markdown, DOCX, EPUB and LaTeX. Chapters become
short lessons, each with a summary, slides and an outline. By default the first chapter of a
course is free and the rest is paid. You can also make a whole course free.

**Learning that sticks:**

- practice checks, graded on the server
- a daily review, scheduled by a spaced-repetition method called FSRS
- streaks, experience points (XP) and weekly challenges
- multiple-choice quizzes, a final assessment and a course grade
- certificates that anyone can verify

**Sign-in without passwords.** Learners use a passkey, an email link, or their Google, Microsoft,
GitHub or Apple account.

**Pages that load fast.** Every page but one is built ahead of time. The exception is the page
that verifies a certificate. The build fails if a page has no title or description.

**Pages people can use.** Browser tests check every page in the sitemap against the WCAG 2.1 AA
accessibility rules.

## Optional extras and what each one needs

Each extra stays off until you set its keys. The site works without any of them.

- **Payments and subscriptions:** Stripe (`STRIPE_RESTRICTED_KEY` and `STRIPE_WEBHOOK_SECRET`).
- **Email sign-in:** Brevo (`BREVO_API_KEY`), which is free for 300 emails a day.
- **Daily reminders:** Brevo, and `ACTION_TOKEN_SECRET` to sign the unsubscribe links.
- **Contact form:** Brevo, an inbox (`CONTACT_TO`), and Cloudflare Turnstile, a free check that
  keeps bots out.
- **Narrated audio and podcast feeds:** a bucket in R2, Cloudflare's file storage, which is free
  up to 10 GB. Computer narration (Kokoro) needs a Mac with Apple silicon.
- **Drafted practice, slides and quizzes:** Claude, through Claude Code or an API key. Drafting
  runs on your machine only.
- **Usage alarms:** Brevo, a read-only Cloudflare analytics token and your account ID.

The [environment reference](docs/reference/environment.md) lists every setting.

## Quick start

1. Run `npm run setup`, if you have not yet. It asks for your site's name, address and legal
   names. It can also create your two databases on Cloudflare. Say no to that for a local trial.
2. Create the local database, build the site and start it:

   ```bash
   npm run db:migrate:local -w @arcadia/web
   npm run build -w @arcadia/web
   npm start -w @arcadia/web
   ```

3. Open http://localhost:8787. Sign-in links print in that terminal.

Setup writes your answers into [`arcadia.config.ts`](arcadia.config.ts) and
`apps/web/wrangler.jsonc`. It also writes local settings with fresh secrets. It is safe to run
again.

The site comes with two sample courses. _Getting started with Arcadia_ walks through everything
here. The other is a small, unlisted demo that the tests use.

## Add your courses

1. List each source folder in [`content/sources/catalog.yaml`](content/sources/catalog.yaml).
   Arcadia reads only the folders listed there. It refuses folders that look personal, such as
   taxes, medical or legal.
2. Describe each course in `content/sources/<course>/book.yaml`. Give its title, its free chapters
   and its category. Categories come from `arcadia.config.ts`.
3. Check the files, copy them in, and turn them into lessons:

   ```bash
   npm run arcadia -- check
   npm run arcadia -- stage my-course
   npm run arcadia -- import my-course
   ```

4. If you like, draft practice checks, slides and quizzes with Claude. The commands are `enrich`,
   `slides` and `coursework`.
5. Read the drafts on the review screen (`review`) and approve them. No draft is published until
   you approve it.

DOCX, EPUB and LaTeX files also need [pandoc](https://pandoc.org) installed. The sample course's
lessons explain each step in more detail.

## Make it yours

Everything that differs between two Arcadia sites is in [`arcadia.config.ts`](arcadia.config.ts).
That covers the name, wordmark, colours, categories, prices, plans, currency, email budget,
crawler rules and more.

Each setting is documented in
[the settings file](packages/domain/src/site/interfaces/site-config.interface.ts). A setting you
leave out keeps [its default](packages/domain/src/site/site-config.ts). The build checks your file
and stops on a typo.

> [!IMPORTANT]
> The terms, privacy and refunds pages are templates filled from your settings. They say so at the
> top until you set `legal.reviewed: true`. Have someone qualified read them first.

## Deploy

You need a free Cloudflare account and a domain on it. The Worker, the Cloudflare program that
runs your site, answers only at your own domain. The $0 does not include the domain.

1. Create the two databases on Cloudflare. Run `npm run setup` again and say yes this time. Each
   deploy creates or updates their tables for you.
2. Push your copy to a GitHub repository of your own.
3. In `apps/web/wrangler.jsonc`, set `AUTH_URL` to your address, for production and for preview.
   Setup does not change it.
4. Set the Worker's secrets. The site cannot run without `BETTER_AUTH_SECRET`. Quizzes, weekly
   challenges and final assessments stay closed without `ACTION_TOKEN_SECRET`.
   [Secrets](docs/runbooks/secrets.md) has the commands.
5. In GitHub, set the repository variables `SITE_URL` and `PREVIEW_URL`.
6. In GitHub, create two environments named `preview` and `production`. Give each the secrets
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
7. Push. The `develop` branch deploys your preview site, and `main` deploys production. Each waits
   for the checks to pass.

[Releasing](docs/runbooks/releasing.md) covers the full path and what to do when a deploy fails.
To take payments, follow the [Stripe go-live](docs/runbooks/stripe-go-live.md) steps.

## Staying on the free plan

Cloudflare's free plan has daily limits:

- **Workers**, which answer requests: 100,000 requests a day and 10 ms of CPU time for each.
- **D1**, the database: 5 million rows read and 100,000 rows written a day.
- **R2**, the file storage: 10 GB. Cloudflare asks for a payment card before it turns R2 on.

Arcadia is built to fit. Pages are built ahead of time, database reads are kept few, and the
Worker must stay under 2.8 MiB. An optional hourly check emails you when a limit is 70% used.

A small catalog needs no R2 at all, because paid lessons are bundled into the Worker by default.
Set `storage.privateFiles: 'r2'` when the catalog grows, or when you add audio.

## How the code is laid out

The code is built in layers, like an onion. Inner layers never depend on outer ones, and
`npm run arch` enforces that. From the inside out:

- **`packages/domain`:** rules and policies in pure TypeScript. It does no I/O and reads no clock.
- **`packages/application`:** the use cases, and the interfaces they need.
- **`packages/infrastructure`:** adapters for D1, R2, Stripe, Better Auth, Brevo, file readers and
  Claude.
- **`apps/web`:** the site, which runs on Cloudflare Workers. It has [its own guide](apps/web/README.md).
- **`apps/importer`:** the `arcadia` command that turns manuscripts into courses.

Three folders sit beside the layers:

- **`packages/platform`:** a TypeScript port of the building blocks in vibey-bootstrap.
- **`content/`:** the catalog, the copied sources and the generated lessons.
- **`docs/`:** references, step-by-step guides and decisions.

## Check a change

`npm run gates` runs everything a change must pass:

- a scan for secrets
- ESLint, Prettier and strict TypeScript
- tests, at 100% coverage for each of the four packages
- the layer rules
- `npm audit`
- the production build and the Worker size limit

## Documentation

- [AGENTS.md](AGENTS.md): the rules every change follows, for people and coding agents.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to propose a change.
- [API routes](docs/reference/routes.md): every route and who may call it.
- [Database](docs/reference/database.md): every table.
- [Decisions](docs/adr/): what was decided and why.
- [SECURITY.md](SECURITY.md): how to report a vulnerability.

## Name and license

Arcadia is named after Arcadia Planitia, a smooth, low plain on Mars with ice close beneath its
surface. It is flat, open ground to build on.

The code is under the [MIT license](LICENSE). Your courses are yours: the license covers the code,
not the content you add.
