#!/bin/sh
# earlier-version.sh <commit> — can the site be put back to that commit on today's database? (design/decisions.md, « Rollback »). It takes app/ as git holds it there into app/.wrangler/earlier, puts every migration of this tree
# beside it, and runs that version's OWN tests of the door, the nightly export and « Je l'ai faite » — its code, its
# tests, today's schema. Beside the gate, not in it: run once before a release that has a migration, with the commit live
# then serves. Sealed as the gate is, reaches nothing; the packages are this checkout's.
set -u
cd "$(dirname "$0")/.." || exit 1
APP=$(pwd -P)
die() { echo "earlier-version: $*" >&2; exit 1; }
[ $# -eq 1 ] || die "usage: sh app/scripts/earlier-version.sh <commit>"
sha=$(git rev-parse --verify --quiet "$1^{commit}") || die "'$1' is not a commit of this repository"
at="$APP/.wrangler/earlier"
rm -rf "$at"
trap 'rm -rf "$at"' EXIT
mkdir -p "$at" "$APP/.wrangler/sealed-home" "$APP/.wrangler/tmp" || die "no folder to work in"
(cd "$(git rev-parse --show-toplevel)" && git archive --format=tar -o "$at/app.tar" "$sha" app) || die "app/ could not be read at $sha"
tar -xf "$at/app.tar" -C "$at" || die "app/ could not be unpacked"
for file in "$at"/app/migrations/*.sql; do
  cmp -s "$file" "$APP/migrations/$(basename "$file")" || die "$(basename "$file") is not the same here and there"
done
cp "$APP"/migrations/*.sql "$at/app/migrations/" || die "the migrations could not be copied"
cd "$at/app" || exit 1
env -i PATH="$PATH" HOME="$APP/.wrangler/sealed-home" TMPDIR="$APP/.wrangler/tmp" WRANGLER_SEND_METRICS=false \
  CLOUDFLARE_CF_FETCH_ENABLED=false "$APP/node_modules/.bin/vitest" run \
  test/door.test.ts test/door-burst.test.ts test/export.test.ts test/cooked.test.ts || die "red: $sha does not hold on this schema"
echo "earlier-version: green $sha, on $(basename "$(ls "$APP"/migrations/*.sql | tail -1)")"
