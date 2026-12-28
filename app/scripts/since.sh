#!/bin/sh
# since.sh <UTC time> — what she wrote after a minute (design/architecture.md §13): read only, on the live block's DB.
# One line a kind — her messages, her photos, her taps, recipe versions, wishes — the count of rows whose `at` is after
# that time, then the newest `at` among them. Run before any Time Travel restore, by an agent, who turns
# his Paris minute into UTC first. It reaches his Cloudflare account and writes nothing. Run from the repository's top.
set -u
cd "$(dirname "$0")/../.." || exit 1
SCRIPT=since.sh
. app/scripts/common.sh
RLIB="app/scripts/restore.mjs"

[ $# -eq 1 ] || die "usage: sh app/scripts/since.sh <UTC time, 2026-12-25T10:30Z>"
sql=$(node "$RLIB" since-sql "$1") || exit 1
echo "database: $(node "$LIB" db live)"
echo "after: $1"
wr d1 execute DB --remote --json --command "$sql" | node "$RLIB" since-print || die "cannot read the live database"
