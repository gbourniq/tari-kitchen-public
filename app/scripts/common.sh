# common.sh — sourced by deploy.sh, probe.sh, turn-test.sh and webkit-check.sh, run from the repository's top: the
# one place that names the two addresses, the file of the test copy's code, the pinned Wrangler and its configuration (design/architecture.md §14,
# « The paths », « The test copy's address »). Every Wrangler command names a binding of app/wrangler.jsonc, whose account_id it carries.

# The test copy's address: its subdomain is your account's; checked by the
# first `deploy.sh test`.
TEST_ADDRESS="https://tari-kitchen-test.<YOUR_SUBDOMAIN>.workers.dev"
LIVE_ADDRESS="https://your-domain.example"
# The test copy's door code: one line `HER_CODE=<six digits>`, in a folder of secrets outside the repository (§3, §4, « The
# test copy has its own door »). Its path is named here alone.
TEST_CODE_FILE="$HOME/secrets/test-code.env"
WRANGLER="app/node_modules/.bin/wrangler"
CONFIG="app/wrangler.jsonc"
LIB="app/scripts/lib.mjs"
# Turns « en cours » started in the last 5 minutes (§14, « the turn check »), read through the database.
TURN_CHECK="SELECT count(*) AS n FROM turn WHERE status = 'en cours' AND started_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 minutes')"

# Every script names its block itself: a CLOUDFLARE_ENV left in the caller's environment would choose one for a
# command that names none (Wrangler 4.176.1 reads it when --env is absent), so it is dropped here.
unset CLOUDFLARE_ENV
wr() { "$WRANGLER" "$@" --config "$CONFIG"; }
die() { echo "$SCRIPT: $*" >&2; exit 1; }
gate_log() { printf '%s/tari-gate.log\n' "$(git rev-parse --path-format=absolute --git-common-dir)"; }
# The WebKit check's green record, a commit a line (§17, layer B): written by webkit-check.sh, asked for by deploy.sh live.
webkit_log() { printf '%s/tari-webkit.log\n' "$(git rev-parse --path-format=absolute --git-common-dir)"; }
