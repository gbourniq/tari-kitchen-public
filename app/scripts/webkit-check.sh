#!/bin/sh
# webkit-check.sh — layer B of the agents' test campaign (design/architecture.md §17), on the test copy only, after
# every `deploy.sh test`, by whoever deployed. No argument. It drives the real site in this computer WebKit
# (webkit-check.swift), coming in as she does: the test copy's code is read by the runner from
# test-code.env in a folder of secrets outside the repository — never printed, never in a variable here. Its cases: (1) the door —
# two taps open nothing, three open the code screen, the code on the page's own keys, her section, the sign-in kept
# across a reload, « Menu » on the home; (2) three made-up photos written by Apple's encoder (webkit-fixtures/:
# upright, orientation 6, 12 MP), stored as photos and shown the right way up; (3) a redraw that gives nothing → an
# original and the photo's own line; (4) a photo with no words → a message that is not empty, and a reply of the
# model's. Prints `ok (n) …` a case, then `webkit: ok <commit>`; red, the failing case as `webkit: red (n) …`, a
# non-zero exit and no record. Green, it records the commit the test copy shows, in the common git folder:
# `deploy.sh live` refuses without it. Its right code spends none of the door's tries. It calls the real
# model once, with three photos — about $0.10 to $0.40 a run (estimate, §17) — and leaves two made-up messages and
# one sign-in on the test copy. It needs Xcode's swift.
set -u
cd "$(dirname "$0")/../.." || exit 1
SCRIPT=webkit-check.sh
. app/scripts/common.sh

[ $# -eq 0 ] || die "it takes no argument: it runs on the test copy, tari-kitchen-test, only"
[ -n "${TEST_ADDRESS:-}" ] || die "the test copy's address is missing: app/scripts/common.sh names it"
[ -n "${TEST_CODE_FILE:-}" ] || die "the file of the test copy's code is not named: app/scripts/common.sh names it"
case "$TEST_ADDRESS" in https://tari-kitchen-test.*) ;; *) die "the test address is not tari-kitchen-test's" ;; esac

# Just after a deploy an edge may still answer with the version before: the commit is taken only once /health has
# shown the same one three times in a row, 2 s apart — read for a minute at most.
commit=""; same=0; tries=0
while [ "$same" -lt 3 ] && [ "$tries" -lt 30 ]; do
  [ "$tries" -eq 0 ] || sleep 2
  now=$(node "$LIB" health-commit "$TEST_ADDRESS/health")
  if [ -n "$now" ] && [ "$now" = "$commit" ]; then same=$((same + 1)); else commit=$now; same=1; fi
  tries=$((tries + 1))
done
[ -n "$commit" ] && [ "$same" -ge 3 ] || die "the test copy's /health did not settle on one commit within a minute"
xcrun swift app/scripts/webkit-check.swift "$TEST_CODE_FILE" \
  "$TEST_ADDRESS" app/scripts/webkit-fixtures || exit 1
[ "$(node "$LIB" health-commit "$TEST_ADDRESS/health")" = "$commit" ] || die "the test copy changed commit during the check: run it again"
printf '%s %s\n' "$commit" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$(webkit_log)"
echo "webkit: ok $commit"
