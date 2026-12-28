#!/bin/sh
# gate.sh — the gate (design/architecture.md §14): the migration and shape tests, the type-check, the unit tests in the
# Workers runtime, the browser tests, a dry-run build of both copies. Prints `ok <step>` per step and last
# `gate: green <tree id>`; red, the failing output, then `gate: red <step>`, a non-zero exit, and no record. Green, it
# records the git tree of app/ — exactly the files it tested, committed or not — with the time, in the common git
# folder; deploy.sh refuses without it.
# Every step runs sealed: an empty HOME of its own and no inherited variable, so no login on this computer reaches a step;
# no metrics are sent, and the local runtime does not fetch Cloudflare's request-properties file (its built-in one is
# used). One-time set-up, from the repository's top: npm ci --prefix app (app/README.md, « Commands »).
set -u
cd "$(dirname "$0")/.." || exit 1
APP=$(pwd -P)
mkdir -p .wrangler/sealed-home .wrangler/tmp

sealed() {
  env -i PATH="$PATH" HOME="$APP/.wrangler/sealed-home" TMPDIR="$APP/.wrangler/tmp" WRANGLER_SEND_METRICS=false \
    CLOUDFLARE_CF_FETCH_ENABLED=false PLAYWRIGHT_BROWSERS_PATH="$APP/.wrangler/playwright-browsers" "$@"
}

step() {
  name=$1
  shift
  if out=$("$@" 2>&1); then echo "ok $name"; else printf '%s\n' "$out"; echo "gate: red $name"; exit 1; fi
}

# The tree tested: app/ as it is on disk, git-ignored files left out, through an index of the gate's own.
tree_of_app() {
  index="$APP/.wrangler/gate-index"
  rm -f "$index"
  GIT_INDEX_FILE="$index" git add --all -- . > /dev/null && GIT_INDEX_FILE="$index" git write-tree --prefix=app/
  status=$?
  rm -f "$index"
  return $status
}

tree=$(tree_of_app) || { echo "gate: red tree"; exit 1; }
step shape sealed node --test --test-reporter=dot test-node/
step types sealed node_modules/.bin/wrangler types --env test --strict-vars=false src/worker-configuration.d.ts
step typecheck sealed node_modules/.bin/tsc -p tsconfig.json
step typecheck-node sealed node_modules/.bin/tsc -p tsconfig.node.json
step typecheck-page sealed node_modules/.bin/tsc -p tsconfig.page.json
step unit sealed node_modules/.bin/vitest run
step browser sealed node_modules/.bin/playwright test
step build-live sealed node_modules/.bin/wrangler deploy --dry-run --outdir .wrangler/dry-run/live
step build-test sealed node_modules/.bin/wrangler deploy --dry-run --env test --outdir .wrangler/dry-run/test
printf '%s %s\n' "$tree" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$(git rev-parse --path-format=absolute --git-common-dir)/tari-gate.log"
echo "gate: green $tree"
