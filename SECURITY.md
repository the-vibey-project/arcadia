# Security policy

## Reporting a vulnerability

Please report security issues privately, through GitHub: open the repository's **Security**
tab and choose **Report a vulnerability**. Do not open a public issue or pull request for one.

Include what you found, how to reproduce it, and what an attacker could do with it. You will
get an answer within a week. Once a fix is released, we credit you in the release notes unless
you ask us not to.

## What is in scope

- The code in this repository: the web app, the Worker, the importer and its review screen,
  and the GitHub workflows.
- Anything that lets someone read paid lessons, answer keys or another learner's data without
  the right access, forge a certificate, grade, payment or entitlement, or run code on the
  server.

Sites run by other people on Arcadia are operated by them. Report a problem with one site's
settings or content to its operator.

## Supported versions

Fixes land on `develop` and are released from `main`. Run the latest `main`.

## For operators

- Keep secrets in `wrangler secret` and GitHub secrets, never in files. `npm run secrets`
  (part of the gates) fails on a live key in any tracked file.
- Give each API token only the permissions the runbooks list.
- Keep `SITE_ENV=development` out of production: it prints sign-in links to the log.
