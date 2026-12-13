# Contributing to Arcadia

Thank you for helping. Arcadia is small enough that one person can read all of it, and the
rules below keep it that way.

## Before you start

- For anything bigger than a fix, open an issue first and say what you want to change and why.
  It saves you building something that does not fit.
- Read [`AGENTS.md`](AGENTS.md): the architecture, the free-tier rules and the gates. It applies
  to people and coding agents alike.

## Making a change

```bash
npm ci
npm run setup        # once: local settings and fresh secrets
npm run gates        # what CI runs; it must pass
```

- Branch from `develop` and open your pull request against `develop`.
- Keep the onion: the domain stays pure, use cases depend on ports, and only the two
  composition roots (`apps/web`, `apps/importer`) build concrete adapters.
- New code comes with tests. The four packages stay at 100% coverage; the app floors in
  `vitest.config.ts` only go up.
- Anything an operator might want to change is a setting in `SiteConfig`
  (`packages/domain/src/site/`), with a default that keeps today's behaviour, not a constant in
  a page.
- A new route, variable, secret or table updates its page in `docs/reference/`;
  `test/docs-reference.test.ts` checks this.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` …).

## What we will not merge

- Anything that needs a paid plan to run. Paid services are welcome only as optional extras
  that switch off cleanly without their keys.
- Runtime work a page could have done at build time.
- Password storage, trackers, or third-party scripts on learner pages.
- Content you do not have the rights to publish, or personal data of any kind, in any file or
  commit.

## Security issues

Please do not open a public issue. See [`SECURITY.md`](SECURITY.md).

## Conduct

Everyone taking part agrees to the [code of conduct](CODE_OF_CONDUCT.md).

By contributing, you agree that your contribution is licensed under the [MIT license](LICENSE).
