# ADR 0006: The onion layers

- **Status:** Accepted. **Date:** 2026-12-09

## Context

The project uses an onion architecture, applying the vibey architecture rules to TypeScript.
The same rules (which lessons are free, what the paid tier opens, when a streak breaks) run in
two places: the Worker and the `arcadia` CLI. Tests must reach 100% coverage without Cloudflare,
Stripe or a model behind them.

## Decision

An npm-workspaces monorepo in layers, with dependencies pointing inward:

| Package                     | Holds                                                    | May import                    |
| --------------------------- | -------------------------------------------------------- | ----------------------------- |
| `packages/domain`           | Pure rules: no I/O, no clock, no randomness, no packages | itself                        |
| `packages/application`      | Use cases and their ports (`interfaces/*.interface.ts`)  | domain                        |
| `packages/infrastructure`   | Adapters: D1, R2, Stripe, Better Auth, readers, LLM      | application, domain, platform |
| `packages/platform`         | The TypeScript port of vibey-bootstrap primitives        | nothing of the other layers   |
| `apps/web`, `apps/importer` | Presentation and the composition roots                   | everything                    |

- **Classes behind interfaces.** `x.ts` sits beside `interfaces/x.interface.ts`. Callers take
  the interface, tests pass doubles, and nothing is monkey-patched.
- **The domain receives "today" and clocks as arguments.** It never reads the wall clock.
- **Composition roots are the only places that construct concrete adapters.** In the Worker
  these are the per-feature modules in `apps/web/lib/` (for example `billing.ts`, `habit.ts`,
  `achievements.ts`); in the CLI, `apps/importer/src/arcadia-cli.ts`.

## Enforcement

- `npm run arch` runs dependency-cruiser with `.dependency-cruiser.cjs`:
  - `domain-independence`: the domain imports nothing outside itself, not even Node built-ins
  - `application-independence`: application imports only itself and the domain
  - `platform-is-a-leaf`: platform imports no layer
  - `onion-layers`: no package imports an app
  - `interfaces-declare-only`: an `interfaces/` module imports only other interfaces or domain
    types
  - `no-circular`
- ESLint (`eslint.config.*`) forbids `Date.now()`, `new Date()`, `Math.random`, `fetch`,
  `crypto` and timers in `packages/domain/src`: "Inject a Clock instead."
- vitest holds every package at 100% statements, branches, functions and lines;
  `test/coverage-floors.test.ts` fails if a floor is lowered or a layer dropped.
- All three run in `npm run gates` and in CI.

## Consequences

- A new rule goes in the domain with its tests first; the web and the CLI then share it.
- The site's settings (`arcadia.config.ts`) follow the same layers: the domain describes and
  resolves them (`resolveSiteConfig`, no I/O), infrastructure validates the file, and the
  composition roots pass each value to the class that needs it as a constructor option
  (ADR 0012).
- Infrastructure has separate entries so the Worker bundles only what it needs:
  `@arcadia/infrastructure/edge` (Web-API-only adapters), `/stripe` (billing routes only) and
  `/enrich` (the CLI only; the Anthropic SDK never reaches the Worker).
- `packages/platform` exists because vibey-bootstrap is Python-only, a capability gap stated in
  each file header. `ActionTokenSigner` stays wire-compatible with `vibey_bootstrap.tokens`; a
  golden vector produced by the Python implementation tests it.
- The first design named one per-request `composition.ts` in the web app; the code instead
  keeps one small composition module per feature in `apps/web/lib/`, so a route loads only its
  own wiring: `billing.ts` keeps the Stripe SDK out of the lesson and media routes, and
  `habit.ts` keeps `ts-fsrs` out of every route but the habit ones.
