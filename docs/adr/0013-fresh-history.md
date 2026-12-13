# ADR 0013: A fresh history for the public repository

- **Status:** Accepted. **Date:** 2026-12-13

## Context

Arcadia's code came from a private repository whose history holds full book manuscripts,
audiobook indexes, personal folder names and account identifiers. Rewriting that history to
remove them is error-prone: one missed blob in one commit publishes it. Publishing the code
must not publish any of it.

## Decision

- **Arcadia starts a new history.** Files were copied from the private working tree, never its
  `.git`; nothing was forked, cherry-picked or rebased across.
- **Content was left behind.** Only the sample course (written for Arcadia) and the demo course
  (written for the tests) are in the repository. Generated output is rebuilt, not copied.
- **A privacy scan gates every commit before publishing.** `scripts/privacy-scan.mjs` checks the
  tree, and with `--history` every commit's patch, against a deny-list of names, domains,
  identifiers and folder names. The deny-list is kept outside the repository, because the list
  itself is private; without `ARCADIA_DENYLIST` the scan passes, so a fresh clone is not blocked.
- **A secret scan runs in CI for everyone** (`npm run secrets`): it needs no private list,
  because it looks for the shapes of live keys rather than for particular values.

## Consequences

- Blame and history begin at Arcadia's first commit; decisions made before it are kept as the
  ADRs 0001-0011, rewritten to stand on their own.
- Operators who keep their courses in a fork should keep that fork private while it holds
  material they may not publish, and can run the privacy scan with their own deny-list.
