#!/usr/bin/env bash
# Post-deploy smoke test: does the deployed site serve its content, not just status codes?
#
# Pages are discovered from the live site, not hard-coded, so renaming a course or a lesson
# cannot break the test: home page → first course → its first lesson → that lesson's audio.
# A fresh deploy can take a moment to answer, so each check retries.
#
# usage:  scripts/smoke-test.sh <base-url>
#         SMOKE_ATTEMPTS=3 SMOKE_DELAY=2 scripts/smoke-test.sh http://127.0.0.1:8799
#         SMOKE_EXPECT_INDEXABLE=1 scripts/smoke-test.sh https://courses.example.org
# SMOKE_EXPECT_INDEXABLE says which site this is: 1, production, which search engines may
# index; 0, preview, which must tell them to stay away. Unset, that check is skipped.
set -u

BASE="${1:?usage: smoke-test.sh <base-url>}"
BASE="${BASE%/}"
ATTEMPTS="${SMOKE_ATTEMPTS:-12}"
DELAY="${SMOKE_DELAY:-10}"

failed=0

fetch() { curl -fsS --max-time 20 "${BASE}$1"; }

# retry <description> <command...>: run until it succeeds or attempts run out.
retry() {
  local what="$1"
  shift
  local attempt
  for ((attempt = 1; attempt <= ATTEMPTS; attempt++)); do
    if "$@"; then
      echo "ok    ${what}"
      return 0
    fi
    if ((attempt < ATTEMPTS)); then sleep "${DELAY}"; fi
  done
  echo "FAIL  ${what}"
  failed=1
  return 1
}

# page_ok <path>: 200 (curl -f fails on 4xx/5xx) and the page has a heading.
page_ok() { fetch "$1" 2>/dev/null | grep -q '<h1'; }

# health_ok: the Worker answers and reaches D1 (the binding and its database exist).
health_ok() { fetch /api/health 2>/dev/null | grep -q '"ok":true'; }

# asset_ok <path>: a static file is served (the vendored Pyodide reached the assets).
asset_ok() { curl -fsS --max-time 20 -o /dev/null -r 0-0 "${BASE}$1"; }

# first_link <path> <pattern>: the first same-site link on a page that matches.
first_link() {
  fetch "$1" 2>/dev/null | grep -oE "$2" | head -n 1
}

# audio_ok <path>: a free lesson's narration is reachable. With R2 signing keys set the
# route redirects to a signed R2 link; without them it streams. Either way, never 4xx/5xx.
audio_ok() {
  local result
  result="$(curl -sS --max-time 20 -o /dev/null -r 0-1 -w '%{http_code} %{redirect_url}' "${BASE}$1")"
  case "${result}" in
    302\ https://*.r2.cloudflarestorage.com/*) echo "      audio: signed R2 redirect" ;;
    200\ * | 206\ *) echo "      audio: streamed by the Worker (no R2 signing keys set)" ;;
    *) return 1 ;;
  esac
}

# status_is <code> <method> <path>: the route answers with exactly this status.
status_is() {
  [ "$(curl -sS --max-time 20 -o /dev/null -X "$2" -w '%{http_code}' "${BASE}$3")" = "$1" ]
}

# post_is <code> <origin> <path> <json>: a JSON POST sent from <origin> gets exactly this status.
post_is() {
  [ "$(curl -sS --max-time 20 -o /dev/null -X POST -H "origin: $2" \
    -H 'content-type: application/json' --data "$4" -w '%{http_code}' "${BASE}$3")" = "$1" ]
}

echo "smoke test: ${BASE}"

retry "home page returns 200 with a heading" page_ok /
retry "/api/health reaches D1" health_ok
retry "Pyodide is served from the site" asset_ok /pyodide/pyodide.mjs
retry "the playground returns 200 with a heading" page_ok /playground
retry "the pricing page returns 200 with a heading" page_ok /pricing
for page in /terms /privacy /refunds /contact; do
  retry "${page} returns 200 with a heading" page_ok "${page}"
done
# Sign-in answers (a missed auth migration makes Better Auth fail every request), and every
# response carries the site's security headers.
auth_ok() { fetch /api/auth/ok 2>/dev/null | grep -q '"ok":true'; }
headers_ok() {
  curl -fsS --max-time 20 -o /dev/null -D - "${BASE}/" |
    grep -qi '^x-frame-options: DENY' &&
    curl -fsS --max-time 20 -o /dev/null -D - "${BASE}/" | grep -qi "^content-security-policy: frame-ancestors 'none'"
}
retry "Better Auth answers" auth_ok
retry "pages carry the security headers" headers_ok
# Billing's gates, seen as a guest: a premium lesson asks to sign in, and the webhook refuses
# a request Stripe did not sign. Neither needs a learner or a Stripe key.
retry "a premium lesson asks a guest to sign in (401)" status_is 401 GET /api/lessons/smoke/test/lesson
retry "the Stripe webhook refuses an unsigned request (400)" status_is 400 POST /api/stripe/webhook
# Practice checks are graded on the server: it refuses another site's post, and answers a
# check that does not exist with 404, not an error.
retry "practice grading refuses a cross-site post (403)" \
  post_is 403 https://example.com /api/practice/check '{"lessonId":"a/b/c","index":0,"choice":0}'
retry "practice grading has no check for an unknown lesson (404)" \
  post_is 404 "${BASE}" /api/practice/check '{"lessonId":"smoke/test/lesson","index":0,"choice":0}'

# The contact form refuses another site's post before it reads anything.
# The daily review and the habit summary are for signed-in learners only.
retry "the daily review page renders" page_ok /review
retry "the daily review asks a guest to sign in (401)" status_is 401 GET /api/review
retry "the habit summary asks a guest to sign in (401)" status_is 401 GET /api/habit
retry "the demo assignment page loads (200)" \
  status_is 200 GET /courses/demo/assignments/explain-retrieval-practice
retry "the weekly challenge page loads (200)" status_is 200 GET /challenge
retry "the weekly challenge needs a sign-in (401)" status_is 401 GET /api/challenge
retry "the demo final assessment page loads (200)" status_is 200 GET /courses/demo/assessment
retry "the final assessment needs a sign-in (401)" status_is 401 GET /api/assessment/demo
retry "an unknown certificate is not found (404)" status_is 404 GET /api/verify/00000000000000000000000000000000
retry "the verify page loads (200)" status_is 200 GET /verify/00000000000000000000000000000000
retry "achievements need a sign-in (401)" status_is 401 GET /api/achievements
retry "the demo quiz asks a guest to sign in (401)" \
  status_is 401 GET /api/assignments/demo/explain-retrieval-practice
retry "the daily email switch asks a guest to sign in (401)" status_is 401 GET /api/account/daily-email
retry "the demo quiz refuses a cross-site post (403)" \
  post_is 403 https://example.com /api/assignments/demo/explain-retrieval-practice '{"token":"t","answers":[]}'
retry "review ratings refuse a cross-site post (403)" \
  post_is 403 https://example.com /api/review '{"ratings":[]}'
# The Pro podcast feed: the link list needs a sign-in, a forged feed link finds nothing, and
# "Reset my podcast links" refuses another site's post.
retry "the podcast link list asks a guest to sign in (401)" status_is 401 GET /api/podcast
retry "a forged podcast feed link is not found (404)" \
  status_is 404 GET /api/podcast/demo/not-a-token.xml
retry "resetting podcast links refuses a cross-site post (403)" \
  post_is 403 https://example.com /api/podcast/reset '{}'
retry "the contact form refuses a cross-site post (403)" \
  post_is 403 https://example.com /api/contact '{"name":"a","email":"a@b.co","topic":"question","message":"m","token":"t"}'
# Search and AI answers: the build's search files are served, and only production may be
# indexed (preview answers every request with x-robots-tag: noindex).
retry "robots.txt is served (200)" status_is 200 GET /robots.txt
retry "sitemap.xml is served (200)" status_is 200 GET /sitemap.xml
retry "llms.txt is served (200)" status_is 200 GET /llms.txt
robots_header() { curl -fsS --max-time 20 -o /dev/null -D - "${BASE}/" | grep -i '^x-robots-tag:'; }
# Fetched first and checked apart: a fetch that fails must fail this check, not pass it.
no_robots_header() { local h; h="$(curl -fsS --max-time 20 -o /dev/null -D - "${BASE}/")" && ! grep -qi '^x-robots-tag:' <<<"$h"; }
noindex_header() { robots_header | grep -qi noindex; }
case "${SMOKE_EXPECT_INDEXABLE:-}" in
  1) retry "production may be indexed (no x-robots-tag)" no_robots_header ;;
  0) retry "preview tells search engines to stay away (x-robots-tag: noindex)" noindex_header ;;
  *) echo "skip  indexing (set SMOKE_EXPECT_INDEXABLE=1 for production, 0 for preview)" ;;
esac

course="$(first_link / '/courses/[a-z0-9-]+"' | tr -d '"')"
if [ -z "${course}" ]; then
  echo "FAIL  no course link on the home page"
  failed=1
else
  retry "course map ${course} returns 200 with a heading" page_ok "${course}"
  lesson="$(first_link "${course}" "${course}/[a-z0-9-]+/[a-z0-9-]+\"" | tr -d '"')"
  if [ -z "${lesson}" ]; then
    echo "FAIL  no lesson link on ${course}"
    failed=1
  else
    retry "free lesson ${lesson} returns 200 with a heading" page_ok "${lesson}"
    # The player's props carry the clip's address; a lesson without narration has none.
    audio="$(first_link "${lesson}" '/api/media/[a-z0-9/-]+' | head -n 1)"
    if [ -n "${audio}" ]; then
      retry "narration ${audio} is reachable" audio_ok "${audio}"
    else
      echo "skip  ${lesson} has no narration"
    fi
  fi
fi

if ((failed)); then
  echo "smoke test FAILED"
  exit 1
fi
echo "smoke test passed"
