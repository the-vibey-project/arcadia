# ADR 0012: One site config

- **Status:** Accepted. **Date:** 2026-12-13

## Context

Arcadia began as one author's course site. Its name, colours, prices, legal names, course
shelves, email limits and rights caps were constants spread across pages, scripts and
packages. To let anyone run their own site, every one of those has to be a setting, and an
operator has to be able to find, change and check them without reading the code.

## Decision

- **One file, `arcadia.config.ts`, at the repository root.** It holds only what differs from
  the defaults. `defineSite()` gives it types and completion in an editor.
- **The type and the defaults live in the domain** (`packages/domain/src/site/`): `SiteConfig`,
  `DEFAULT_SITE_CONFIG`, and `resolveSiteConfig`, which merges objects and replaces lists. The
  domain describes and resolves the config; it does not read files or validate them.
- **Infrastructure validates it** with zod (`SiteConfigLoader`): strict objects, so a misspelt
  key fails, with a message that names the setting. `npm run content` loads it before anything
  else, so every build and every deploy checks it.
- **Packages never import it.** Each class takes the values it needs as constructor options
  with today's defaults (`RightsPolicy`, `SearchText`, `EmailKit`, `SourceCatalogPolicy`,
  `KokoroNarrator`, the Stripe adapters …). The two composition roots pass them in:
  `apps/web/lib/site.ts` (`SITE`) and `apps/importer/src/main.ts`. The onion contracts in
  `npm run arch` are unchanged.
- **Prerendered pages read it at build time.** `npm run content` writes the checked settings to
  `apps/web/.content/site.json`; `vite.config.ts` turns what the Worker needs into `define`
  constants. A page never reads a Cloudflare binding to learn a setting.
- **What a setting cannot express stays code.** Secrets are Cloudflare and GitHub secrets.
  Per-course facts stay in each `book.yaml`; a course names its shelf with `category:`, which
  `arcadia check` matches against the config's `categories`.

## Consequences

- A fork changes one file, and `npm run setup` writes its basics.
- Adding a setting means a field in the interface, a default, a schema entry and a test in
  both packages; the default must keep the current behaviour.
- Pages and scripts must take names, colours and copy from `SITE`, never a literal. Tests that
  used to pin one site's values now check them against `SITE`.
