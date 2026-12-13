---
id: getting-started/deploy-your-site/what-you-need-first
title: "What you need first"
chapter: "Deploy your site"
words: 512
minutes: 3
---

# What you need first

You need three things before your first deploy. The first is a copy of the code: fork the
Arcadia repository on GitHub, or clone it and push it to a repository of your own. The second
is a free Cloudflare account. The third is a domain you control, or a part of one, such as
`courses.example.com`; until you have one, the address Cloudflare gives every Worker is enough
to try things out.

Install the dependencies once with `npm ci`. Everything else is a script in `package.json`, so
you never need to remember a long command.

## Run the setup

Run `npm run setup` and answer its questions: the site's name, its address, and who runs it.
The setup writes your answers to `arcadia.config.ts`, the one file that makes the site yours.
It then creates the D1 database with Wrangler, Cloudflare's command-line tool, fills its id
into `apps/web/wrangler.jsonc`, and writes a `.dev.vars` file for local development.

Secrets are never written into files the repository tracks. The setup prints which ones to add
and how: each is typed into a prompt that `wrangler secret put` opens, so it never appears in
your shell history or in the code.

To see the site on your own machine before it goes anywhere, run the database migrations
locally with `npm run db:migrate:local -w @arcadia/web`, build it with `npm run build:web`,
and start it with `npm start -w @arcadia/web`. Sign-in links are printed in that terminal
instead of being emailed, so you can sign in without an email provider.

## Your first deploy

Deploying is one command: `npm run deploy -w @arcadia/web`. It builds the content, prerenders
every page, checks that none failed to prerender, and uploads the Worker. The build refuses to
deploy a page that is missing its title, its description, or the tag that tells search engines
what to do with it, so mistakes surface on your machine and not on the live site.

After the first deploy, apply the database migrations to the live database with
`npm run db:migrate:remote -w @arcadia/web`, then open your address. You will see the home
page with the sample courses on it.

For deploys after that, the repository's GitHub workflows can do the work: a push to the
`develop` branch deploys a preview site, and a push to `main` deploys production. Each deploy
ends with a smoke test that fetches the important pages and fails loudly if one is wrong.

## Make it yours

Open `arcadia.config.ts`. Every setting you leave out keeps a sensible default, so the file
holds only what differs: your site's name and the two halves of its wordmark, your address,
who sells the paid tier and under which law, three accent colours, and the shelves your
courses sit on. A shelf is a category with a label, a short blurb and an accent colour.

The content build checks the file every time it runs. A misspelt setting or a colour that is
not a colour fails the build with a message naming the setting, so you find out at once
rather than after a deploy.
