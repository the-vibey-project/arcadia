# ADR 0002: Better Auth without passwords

- **Status:** Accepted. **Date:** 2026-12-10

## Context

The plan asks for sign-in "as easy as possible": Google, Microsoft, Apple and the like, in two
clicks or fewer. The Worker gets 10 ms of CPU per request on the free plan. Password hashing
(scrypt) would blow past that on every sign-in. ADR 0001 showed that Better Auth 1.7 runs on
D1 inside a Worker, takes the D1 binding directly, and checks its schema at startup.

## Decision

- **Better Auth** on D1, mounted at `/api/auth/[...all]`. Sign-in methods:
  - Google, Microsoft and GitHub, each shown only once its keys are secrets
    (`apps/web/lib/sign-in-config.ts`).
  - Apple behind its own keys, since Sign in with Apple needs the $99/yr Apple Developer
    Program, the one non-free item in the plan.
  - Passkeys, always. Their ECDSA/RSA checks run in WebCrypto.
  - Magic links by email, valid for 10 minutes (`SIGN_IN_LINK_MINUTES`); only a hash of the
    token is stored. Sending them is ADR 0003.
- **No passwords.** Nothing in the site hashes a password.
- **Account linking by email, trusted providers only.** `TRUSTED_PROVIDERS` in
  `apps/web/lib/auth-options.ts` is Google, GitHub and Apple: providers that verify every
  email. A trusted provider links even when it does not vouch for the address, so Microsoft is
  never trusted: its "common" tenant lets an account carry an unverified email, which would let
  someone sign in as any learner. Microsoft still links, but only on an email it reports as
  verified. This rule landed on 2026-12-11 (`585fce0`).
- **Better Auth's own rate limit is switched on explicitly**, because it keys on `NODE_ENV`,
  which a Worker never sets.
- **Built at Worker startup.** `apps/web/worker/index.ts` builds the auth instance while the
  Worker starts. Startup has its own 1 s budget and is not billed to a request. Cold auth
  requests went from 100-211 ms to 21-65 ms of CPU on preview (`5ed438c`). The sign-in methods
  list reads `lib/sign-in-config.ts`, a 1 KiB chunk, and never loads Better Auth (`9f56365`).
- **Sessions use the signed cookie cache** (5 minutes), so most requests check the session
  without a D1 read.
- **Guests need no account.** Progress lives in `localStorage` and merges into the account that
  signs in. Prerendered pages ask for the session only when a sign-in hint exists.

## Consequences

- Anything that changes the auth schema (plugins, user fields) lives in
  `apps/web/lib/auth-options.ts`, which both the Worker and the migration generator import.
  After a change, `npm run db:auth-migration -w @arcadia/web` writes the new `migrations/*.sql`.
  Better Auth answers 500 until its tables exist.
- Microsoft must never be added to `TRUSTED_PROVIDERS`.
- Locally, `AUTH_URL=http://localhost:8787` and `npm start` passes `--local-upstream`; without
  it `wrangler dev` rewrites `Origin` to the production host and Better Auth refuses sign-ins.
- Every response carries the headers in `apps/web/lib/security-headers.ts` (added with the same
  security change as the trusted providers).

## Alternatives considered

- **Passwords:** rejected in the plan. Hashing would pass the 10 ms CPU limit, and it is the
  worse experience.
- **Building Better Auth on the first auth request:** what M3 first shipped. It cost 100-211 ms
  of CPU on a cold request, so it moved to startup the same day.
