#!/bin/sh
# probe.sh <test|live|URL> — the one way to read an address (design/architecture.md §14): a single GET that never
# follows a redirect, with the scripts' User-Agent; `test` is the test copy's /health, `live` is
# https://your-domain.example/health, a URL is read as given. Prints the status line, the headers Location and
# X-Robots-Tag (or none), then the body — for a 200, a 301 or a 503 alike. Read only.
set -u
cd "$(dirname "$0")/../.." || exit 1
SCRIPT=probe.sh
. app/scripts/common.sh

case "${1:-}" in
  test) url="$TEST_ADDRESS/health" ;;
  live) url="$LIVE_ADDRESS/health" ;;
  http://*|https://*) url=$1 ;;
  *) die "usage: sh app/scripts/probe.sh test | live | <URL>" ;;
esac
node "$LIB" probe "$url" || die "no answer from $url"
