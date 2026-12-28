#!/bin/sh
# restore.sh <night> restore | local — what proves a restore (design/architecture.md §13): a night of her backup is
# checked against its manifest, the schema is built by the migrations, the target is refused if it holds a row the
# night does not, each row is replayed as its own INSERT OR IGNORE, and every table is read back and compared.
# The backup is a folder outside this repository, its own private repository, named by the one line of
# tools/backup.path; a night is a commit of it, « chore: night <night> », read from that commit
# into the temporary folder — or, while the folder is not a repository yet, the folder as it stands.
# It writes into ONE of two places and no other: `restore` — the database tari-db-restore, through the binding DB of
# the block of that name, which no Worker reads (run
# again on the same night, it finishes a run cut half-way) — or `local`, a local database made in the temporary folder
# and removed with it, which reaches nothing. Never `test`, never a database's name; `live` is not built.
# It never deploys. Her rows written here — the night's files, the .sql files, the local database — live in the
# system's temporary folder and are removed at the end. Run from the repository's top.
set -u
cd "$(dirname "$0")/../.." || exit 1
SCRIPT=restore.sh
. app/scripts/common.sh
RLIB="app/scripts/restore.mjs"

usage="usage: sh app/scripts/restore.sh <night, YYYY-MM-DD> restore | local"
[ $# -eq 2 ] || die "$usage"
night=$1
case "$night" in [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;; *) die "$usage" ;; esac
case "$2" in
  restore)
    db=$(node "$LIB" db restore) || die "cannot read the restore block's DB in $CONFIG"
    [ "$db" = tari-db-restore ] || die "the restore block's DB names '$db', not tari-db-restore: nothing written"
    # Wrangler reaches a database by its id, whatever the name beside it says: never live's, never the test copy's.
    id=$(node "$LIB" dbid restore) || die "cannot read the restore block's database id in $CONFIG"
    for other in live test; do
      [ -n "$id" ] && [ "$id" != "$(node "$LIB" dbid "$other")" ] || die "the restore block's DB has the $other block's database id: nothing written"
    done ;;
  local) db="the local database" ;;
  live) die "live is not built: a restore into live waits until it is needed, on his go (design/decisions.md, v2.39)" ;;
  *) die "'$2' is not a target — $usage" ;;
esac
block=$2

tmp=$(mktemp -d "${TMPDIR:-/tmp}/tari-restore.XXXXXX") || die "no temporary folder"
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' INT TERM
case "$tmp" in *[[:space:]]*) die "the temporary folder's path holds a space: $tmp" ;; esac
if [ "$block" = restore ]; then target="--env restore --remote"; else target="--local --persist-to $tmp/state"; fi

# The night: a commit of the backup's repository, or its folder as it stands. The photos are read where they are.
backup=$(node "$RLIB" backup-path) || exit 1
[ -d "$backup" ] || die "no folder $backup: nothing pulled yet"
if [ -e "$backup/.git" ]; then
  commit=$(git -C "$backup" log -1 --format=%H --fixed-strings --grep="chore: night $night") || die "cannot read the history of $backup"
  [ -n "$commit" ] || die "no commit of the night $night in $backup"
  mkdir "$tmp/night" || die "no temporary folder"
  git -C "$backup" archive "$commit" -- . ":(exclude)photos" | tar -x -C "$tmp/night" || die "cannot read the night $night from $backup"
  from="$tmp/night"
else
  from="$backup"
fi

# (1) The manifest, before any write.
node "$RLIB" check "$from" "$night" "$backup/photos" || exit 1
echo "database: $db"

# One that already holds a row the night does not is
# refused here, its migrations untouched. Read only.
if [ "$block" = restore ]; then
  wr d1 execute DB $target --json --command "SELECT name FROM sqlite_master WHERE type = 'table'" > "$tmp/tables.json" || die "cannot read $db"
  sql=$(node "$RLIB" counts-sql "$from" pre < "$tmp/tables.json") || exit 1
  if [ -n "$sql" ]; then
    wr d1 execute DB $target --json --command "$sql" > "$tmp/counts.json" || die "cannot count the rows on $db"
    node "$RLIB" counts-check "$from" "$db" pre < "$tmp/counts.json" || exit 1
  fi
fi

# (2) The schema first, by the migrations; the target must end at the export's version.
wr d1 migrations apply DB $target || die "the migrations did not apply to $db"

# (3) A target holding rows the night does not hold is never written to. Read only, with the schema's own check.
wr d1 execute DB $target --json --command "$(node "$RLIB" counts-sql "$from")" > "$tmp/counts.json" || die "cannot count the rows on $db"
node "$RLIB" counts-check "$from" "$db" < "$tmp/counts.json" || exit 1

# (4) The replay: each row its own INSERT OR IGNORE, a few hundred a file.
mkdir "$tmp/sql" || die "no temporary folder"
node "$RLIB" sql "$from" "$tmp/sql" || exit 1
for file in "$tmp"/sql/*.sql; do
  [ -f "$file" ] || continue
  wr d1 execute DB $target --file "$file" --yes > "$tmp/out.txt" 2>&1 || { tail -5 "$tmp/out.txt" >&2; die "the replay stopped: run it again on the same night"; }
done

# (5) Every table read back, row against line. Read only.
while :; do
  sql=$(node "$RLIB" verify-sql "$from" "$tmp/state.json") || exit 1
  [ -n "$sql" ] || break
  wr d1 execute DB $target --json --command "$sql" > "$tmp/page.json" || die "cannot read $db back"
  node "$RLIB" verify-take "$from" "$tmp/state.json" < "$tmp/page.json" || exit 1
done
node "$RLIB" report "$tmp/state.json" "$night" "$block"
