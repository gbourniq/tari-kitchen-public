#!/bin/sh
# deploy.sh test | live <sha> ["rien pour elle"] — the one deploy path (design/architecture.md §14, the `deploy.sh` rows): it refuses
# without the gate's green record for this exact tree of app/; applies the migrations through the block's binding DB
# after naming the database; refuses while a turn runs (read through the database, never the address); deploys with
# the commit and a message naming the copy; then shows what is serving. Run from the repository's top by an agent:
# `test` without asking each time, `live` only on the owner's yes. It reaches his Cloudflare account; no
# test runs it. It never calls rollback, secret, or versions upload/deploy: a rollback is his, by hand.
set -u
cd "$(dirname "$0")/../.." || exit 1
SCRIPT=deploy.sh
. app/scripts/common.sh

usage="usage: sh app/scripts/deploy.sh test | live <sha> ['rien pour elle']"
case "${1:-}" in
  test) [ $# -eq 1 ] || die "$usage"; block=test; envflag="--env test" ;;
  live) { [ $# -eq 2 ] || { [ $# -eq 3 ] && [ "$3" = "rien pour elle" ]; }; } || die "$usage"; block=live; envflag="" ;;
  *) die "$usage" ;;
esac

# (1) Only a committed tree the gate passed, and for live, the commit the test copy already shows and the WebKit
# check passed there (§17, layer B).
[ -z "$(git status --porcelain -- app)" ] || die "app/ has uncommitted changes: commit them, run the gate, then deploy"
head=$(git rev-parse HEAD) || die "no commit here"
tree=$(git rev-parse HEAD:app) || die "no app/ at HEAD"
log=$(gate_log)
{ [ -f "$log" ] && grep -q "^$tree " "$log"; } || die "no green gate recorded for app/ at $tree: run sh app/scripts/gate.sh"
if [ "$block" = live ]; then
  want=$(git rev-parse --verify --quiet "$2^{commit}") || die "'$2' is not a commit"
  [ "$want" = "$head" ] || die "HEAD is $head, not $2: check out $2 first"
  shown=$(node "$LIB" health-commit "$TEST_ADDRESS/health")
  [ "$shown" = "$head" ] || die "the test copy shows '${shown}', not $head: run sh app/scripts/deploy.sh test first"
  wlog=$(webkit_log)
  { [ -f "$wlog" ] && grep -q "^$head " "$wlog"; } || die "no green WebKit check recorded for $head: run sh app/scripts/webkit-check.sh"
  # What is new for her: a line of « Quoi de neuf » live does not show yet, or the words said here.
  if [ "${3:-}" = "rien pour elle" ]; then
    echo "new for her: rien pour elle"
  else
    serving=$(node "$LIB" health-commit "$LIVE_ADDRESS/health")
    node "$LIB" news "$head" "$serving" || die "this release does not say what is new for her"
  fi
fi

# (2) The migrations, through the block's binding DB, after naming the database it points at.
db=$(node "$LIB" db "$block") || die "cannot read the $block block's DB in $CONFIG"
echo "database: $db"
wr d1 migrations apply DB $envflag --remote || die "the migrations did not apply to $db"

# (3) The turn check: no turn « en cours » started in the last 5 minutes.
running=$(wr d1 execute DB $envflag --remote --json --command "$TURN_CHECK" | node "$LIB" count) || die "the turn check could not read $db"
[ "$running" = 0 ] || die "$running turn(s) running on $db: wait for them to end, then deploy again"

# (4) The deploy, carrying the commit, under a message that names the copy and the commit.
wr deploy $envflag --var "DEPLOY_COMMIT:$head" --message "$block-$head" || die "the deploy failed"

# (5) and (6): what is serving.
if [ "$block" = test ]; then
  echo "address: $TEST_ADDRESS"
  echo "version: test-$head"
  node "$LIB" wait-health "$TEST_ADDRESS/health" "$head" 60 || die "the test copy's /health did not show $head within a minute"
else
  newest=$(wr versions list --name tari-kitchen --json | node "$LIB" newest-version) || die "versions list could not be read"
  case "$newest" in "live-$head "*) ;; *) die "the newest version is '$newest', not live-$head" ;; esac
  if [ "$(node "$LIB" routes live)" = 0 ]; then
    echo "address: none yet"
    echo "version: $newest"
    echo "health: not read — live has no address yet"
  else
    echo "address: $LIVE_ADDRESS"
    echo "version: $newest"
    node "$LIB" wait-health "$LIVE_ADDRESS/health" "$head" 120 || true
  fi
fi
echo "deploy: green $block $head"
