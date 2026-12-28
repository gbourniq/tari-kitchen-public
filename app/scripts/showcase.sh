#!/bin/sh
# The showcase (app/e2e/showcase.mjs): the site on this computer with the model's stand-in, a full made-up book and a
# made-up sign-in — no key, no spend, nothing on Cloudflare. Sealed as the gate's steps are: an empty HOME of its own
# and no inherited variable, so no login on this computer reaches it. It prints the addresses to open and stays up until
# Ctrl-C.   sh app/scripts/showcase.sh [--empty | --waiting | --photos]
set -eu
APP="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
mkdir -p "$APP/.wrangler/sealed-home" "$APP/.wrangler/tmp"
cd "$APP"
exec env -i PATH="$PATH" HOME="$APP/.wrangler/sealed-home" TMPDIR="$APP/.wrangler/tmp" WRANGLER_SEND_METRICS=false \
  CLOUDFLARE_CF_FETCH_ENABLED=false node e2e/showcase.mjs "$@"
