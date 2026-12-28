#!/bin/sh
# turn-test.sh — the one-turn test, on the test copy only (design/architecture.md §14). No argument; it refuses
# anything but tari-kitchen-test. It goes through the door as she does: one try of the test code, read from
# test-code.env in a folder of secrets outside the repository (the line HER_CODE=…) and never printed, whose cookie it keeps for
# the run; then it posts one fixed French message and reads the turn every 2 s for 3 min at most. Prints the turn's
# status, the reply, its cost in dollars, then what /health
# shows — then
# `turn-test: ok` or `turn-test: <status>`, which says the turn alone. It calls
# the real model on the test copy — a few cents a run, under its daily cap
set -u
cd "$(dirname "$0")/../.." || exit 1
SCRIPT=turn-test.sh
. app/scripts/common.sh

[ $# -eq 0 ] || die "it takes no argument: it runs on the test copy, tari-kitchen-test, only"
[ "$(node "$LIB" worker test)" = tari-kitchen-test ] || die "the test block does not deploy tari-kitchen-test"
case "$TEST_ADDRESS" in https://tari-kitchen-test.*) ;; *) die "the test address is not tari-kitchen-test's" ;; esac

out=$(TARI_TEST_CODE_FILE="${TARI_TEST_CODE_FILE:-$TEST_CODE_FILE}" node "$LIB" turn-test "$TEST_ADDRESS")
printf '%s\n' "$out"
turn=$(printf '%s\n' "$out" | sed -n 's/^turn: //p')
status=$(printf '%s\n' "$out" | sed -n 's/^status: //p')
if [ -n "$turn" ]; then
  wr d1 execute DB --env test --remote --json \
    --command "SELECT coalesce(sum(cost_micro), 0) AS n, coalesce(sum(CASE WHEN closed_at IS NULL THEN reserved_micro END), 0) AS open FROM model_call WHERE turn_id = '$turn'" \
    | node "$LIB" dollars || echo "cost: not read"
fi
sh app/scripts/probe.sh test
[ "$status" = fait ] || { echo "turn-test: ${status:-no answer}"; exit 1; }
echo "turn-test: ok"
