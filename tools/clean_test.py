#!/usr/bin/env python3
"""clean_test.py: put the TEST copy's database back to a clean state. It never touches any other database.

Why this shape: every table of the app refuses DELETE by trigger (app/migrations/), so the test copy is not emptied
row by row. Instead D1's Time Travel puts `tari-db-test` back to a point before testers wrote to it; the restore
returns the bookmark it replaced, so it can itself be undone. Then `deploy.sh test` applies the migrations written
after that point.

  python3 tools/clean_test.py save   [--app DIR]                export tari-db-test, load the copy into an empty
                                                                local D1, compare every table's row count
  python3 tools/clean_test.py restore --to RFC3339 [--app DIR] --yes
                                                                Time Travel tari-db-test to that instant; needs a
                                                                proven save from the last 2 hours; prints the
                                                                undo bookmark
  python3 tools/clean_test.py selftest                          offline: the refusals

The demo's baseline. The test copy is also a demo with made-up content. Once it is filled and checked its state is
NOTED, then PUT BACK whenever agents or testers have been through it:

  python3 tools/clean_test.py baseline note     [--app DIR]     note this moment as the baseline: the database's
                                                                bookmark, and how many rows each table holds
  python3 tools/clean_test.py baseline summary  [--app DIR]     a save, then what was done there since the baseline:
                                                                messages, recipes, a look kept. Changes nothing
  python3 tools/clean_test.py baseline return   [--app DIR] --yes
                                                                refused unless `baseline summary` was run in the last
                                                                ten minutes and nothing a return would lose has
                                                                changed since. The same save and the same summary
                                                                FIRST; then the return to the baseline's bookmark, the
                                                                migrations written since, the sign-ins of that save,
                                                                and a new baseline noted

A return keeps the sign-ins and nothing else: every device signed in since stays signed in (their rows are hashes, no
secret), a sign-in revoked since stays revoked, and a look kept since goes with the rest and is named in the summary.
It checks first and stops rather than leave a silent half: a turn running, no baseline, a baseline past Cloudflare's
thirty days, an --app at another schema than the copy's, a sign-in that depends on a row the return removed. Whatever
stops it after the return, it prints how to undo. It is run on a deploy path, never by a tester on their own, and only
after the owner has seen the summary. It prints counts and recipe titles only: never a message's words, a code or a
hash. Tested against a local database, never the account: app/test-node/baseline.test.ts.

Bound to tari-db-test twice: by its name and by its database_id, both read from app/wrangler.jsonc's env.test and
compared with the values below; anything else is refused before Wrangler runs. Set TARI_TEST_DB_ID to your test
database's id (the same as in app/wrangler.jsonc). Live (tari-db) and the restore database are never named.

Saves go to TARI_SAVES_DIR (default: a folder of the home directory, outside every repository).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

NAME = "tari-db-test"
DB_ID = os.environ.get("TARI_TEST_DB_ID", "<YOUR_ID_OF_tari-db-test>")
SAVES = Path(os.environ.get("TARI_SAVES_DIR") or Path.home() / "Library" / "Application Support" / "tari-kitchen" / "test-saves")
FRESH = 2 * 3600
BASELINE = SAVES / "baseline.json"
# What the last `baseline summary` showed, and when: a return goes only on a summary somebody has just had to read.
SHOWN = SAVES / "summary-shown.json"
SHOWN_FRESH = 10 * 60
# Not compared between the summary and the return: the sign-ins, which a return keeps; and the events, where each page
# seen on the demo is a row. A look kept, a recipe published are compared by what the summary says of them; and the
# door's counts, addresses and links (app/migrations/0010_comptage.sql), which come and go by themselves.
NOT_COMPARED = {"session", "event", "comptage", "adresse", "passe"}
# How long Cloudflare keeps a database's past: the pinned Wrangler's own help says « 7 days on Workers Free or 30 days
# on Workers Paid ». This is the paid plan's figure less one day of margin; lower it on the free plan.
KEPT_DAYS = 29
# What a sign-in's row holds that names no other row (app/migrations/0003_door.sql). Any other column must be a
# `<table>_id`, whose row is looked for after a return; one that is neither stops the return before it begins.
SESSION_PLAIN = {"id", "sha256", "device", "revoked_at", "at"}


def die(msg: str) -> None:
    print(f"clean_test: {msg}", file=sys.stderr)
    sys.exit(1)


def strip_comments(text: str) -> str:
    out, i, q = [], 0, None
    while i < len(text):
        c = text[i]
        if q:
            out.append(c)
            if c == "\\":
                out.append(text[i + 1]); i += 1
            elif c == q:
                q = None
        elif c == '"':
            q = c; out.append(c)
        elif text.startswith("//", i):
            while i < len(text) and text[i] != "\n":
                i += 1
            continue
        elif text.startswith("/*", i):
            i = text.index("*/", i) + 2
            continue
        else:
            out.append(c)
        i += 1
    return re.sub(r",(\s*[}\]])", r"\1", "".join(out))


def bound(config: Path) -> None:
    """Refuse unless env.test's one D1 binding is tari-db-test with its known id."""
    cfg = json.loads(strip_comments(config.read_text()))
    dbs = cfg.get("env", {}).get("test", {}).get("d1_databases", [])
    if len(dbs) != 1 or dbs[0].get("database_name") != NAME or dbs[0].get("database_id") != DB_ID:
        die(f"env.test's database is not {NAME} with its known id: refused")


def app_dir(arg: str) -> Path:
    root = Path(__file__).resolve().parent.parent
    app = (root / arg).resolve()
    if not (app == root / "app" or app.is_relative_to(root / ".claude" / "worktrees") and app.name == "app"):
        die("--app must be this repository's app/ or a worktree's")
    wr = app / "node_modules" / ".bin" / "wrangler"
    if not wr.exists():
        die(f"no Wrangler under {app} (npm ci --prefix it)")
    return app


def wrangler(app: Path, *args: str) -> str:
    env = {k: v for k, v in os.environ.items() if not k.startswith(("WRANGLER_", "CLOUDFLARE_", "CF_"))}
    r = subprocess.run([str(app / "node_modules" / ".bin" / "wrangler"), *args, "--config", str(app / "wrangler.jsonc")],
                       capture_output=True, text=True, env=env, stdin=subprocess.DEVNULL)
    if r.returncode:
        die(f"wrangler {args[0]} {args[1]} failed: {r.stderr.strip().splitlines()[-1:] or r.stdout[-200:]}")
    return r.stdout


def counts(app: Path, where: list[str]) -> dict[str, int]:
    q = "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name"
    names = [r["name"] for r in json.loads(wrangler(app, "d1", "execute", "DB", *where, "--json", "--command", q))[0]["results"]]
    sel = "SELECT " + ", ".join(f"(SELECT count(*) FROM \"{n}\") AS \"{n}\"" for n in names)
    return dict(json.loads(wrangler(app, "d1", "execute", "DB", *where, "--json", "--command", sel))[0]["results"][0])


def save(app: Path, read=None):
    """The export, proven. `read(app, where)`, when given, reads the proven copy before it is removed; its answer is returned."""
    bound(app / "wrangler.jsonc")
    SAVES.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    sql = SAVES / f"{NAME}-{stamp}.sql"
    remote = counts(app, ["--env", "test", "--remote"])
    wrangler(app, "d1", "export", "DB", "--env", "test", "--remote", "--output", str(sql))
    with tempfile.TemporaryDirectory(prefix="tari-clean-") as tmp:
        where = ["--env", "test", "--local", "--persist-to", tmp]
        wrangler(app, "d1", "execute", "DB", *where, "--yes", "--file", str(sql))
        local = counts(app, where)
        if local != remote:
            diff = {t: (remote.get(t), local.get(t)) for t in set(remote) | set(local) if remote.get(t) != local.get(t)}
            die(f"the saved copy does not match: {diff}; nothing is proven, nothing restored")
        found = read(app, where) if read else None
    (SAVES / f"{NAME}-{stamp}.proven.json").write_text(json.dumps({"sql": sql.name, "counts": remote}, indent=1))
    print(f"clean_test: saved and proven — {sum(remote.values())} rows in {len(remote)} tables, {sql}", flush=True)
    return found


def proven_recent() -> Path | None:
    now = dt.datetime.now().timestamp()
    ok = [p for p in SAVES.glob(f"{NAME}-*.proven.json") if now - p.stat().st_mtime < FRESH] if SAVES.exists() else []
    return max(ok, key=lambda p: p.stat().st_mtime) if ok else None


def to_instant(s: str) -> str:
    try:
        t = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        die("--to must be an RFC3339 instant, e.g. 2020-01-01T12:00:00.000Z")
    if t.tzinfo is None:
        die("--to must carry its zone (Z)")
    return s


def restore(app: Path, to: str, yes: bool) -> None:
    bound(app / "wrangler.jsonc")
    to = to_instant(to)
    if not proven_recent():
        die("no proven save of tari-db-test in the last 2 hours: run `save` first")
    if not yes:
        die("restore rewinds tari-db-test: add --yes")
    out = wrangler(app, "d1", "time-travel", "restore", NAME, "--timestamp", to, "--json")
    print(out.strip())
    print("clean_test: restored; undo = the « previous_bookmark » above (time-travel restore --bookmark). Now: sh app/scripts/deploy.sh test")


# --- the demo's baseline

REMOTE = ["--env", "test", "--remote"]


def rows(app: Path, where: list[str], *queries: str) -> list[list[dict]]:
    """Each query's rows, read in one call."""
    out = json.loads(wrangler(app, "d1", "execute", "DB", *where, "--json", "--command", " ".join(q + ";" for q in queries)))
    if len(out) != len(queries):
        die(f"{len(out)} answers for {len(queries)} questions")
    return [r["results"] for r in out]


def literal(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return repr(value)
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    die("a sign-in holds a value that is not text, a number or nothing: refused")


def no_turn(app: Path) -> None:
    """The deploy's own turn check, word for word (app/scripts/common.sh): never under a turn that is running."""
    check = re.search(r'^TURN_CHECK="(.*)"$', (app / "scripts" / "common.sh").read_text(), re.M)
    if not check:
        die("no TURN_CHECK in app/scripts/common.sh")
    n = rows(app, REMOTE, check.group(1))[0][0]["n"]
    if n:
        die(f"{n} turn(s) running on {NAME}: wait for them to end")


def baseline() -> dict:
    if not BASELINE.exists():
        die("no baseline noted yet: once the demo is filled and checked, run `baseline note`")
    base = json.loads(BASELINE.read_text())
    if base.get("database") != NAME:
        die(f"the baseline noted is not {NAME}'s: refused")
    return base


def note(app: Path) -> None:
    """Notes this moment as the baseline. Counted before and after the bookmark is read: a copy in use is not noted."""
    bound(app / "wrangler.jsonc")
    no_turn(app)
    before = counts(app, REMOTE)
    bookmark = json.loads(wrangler(app, "d1", "time-travel", "info", NAME, "--json")).get("bookmark")
    if not isinstance(bookmark, str) or not re.fullmatch(r"[0-9A-Za-z-]{8,200}", bookmark):
        die("no bookmark was given: no baseline noted")
    if counts(app, REMOTE) != before:
        die("the copy was written to while the baseline was being noted: run it again when it is quiet")
    SAVES.mkdir(parents=True, exist_ok=True)
    at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    noted = {"database": NAME, "bookmark": bookmark, "at": at, "counts": before}
    # Every baseline ever noted is kept, one a line; the newest is the one a return goes to.
    with (SAVES / "baselines.jsonl").open("a") as f:
        f.write(json.dumps(noted) + "\n")
    BASELINE.write_text(json.dumps(noted, indent=1))
    print(f"clean_test: baseline noted — {at}, {sum(before.values())} rows, bookmark {bookmark}")


def since(base: dict):
    """Reads from the proven copy what was done since the baseline, and the sign-ins it holds. No row is ever deleted,
    so what was written since is what stands past the baseline's count, in the order rows were made: no clock is compared."""
    def new(table: str, columns: str) -> str:
        return f'(SELECT {columns} FROM "{table}" ORDER BY rowid LIMIT -1 OFFSET {int(base["counts"].get(table, 0))})'

    def read(app: Path, where: list[str]) -> dict:
        who, recipes, looks, sessions, columns, leans, tables, schema = rows(
            app, where,
            f"SELECT who, count(*) AS n FROM {new('message', 'who')} GROUP BY who",
            f"SELECT json_extract(v.body, '$.title') AS title, r.state AS state, r.id IN (SELECT id FROM {new('recipe', 'id')}) AS made"
            " FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version"
            f" WHERE r.id IN (SELECT recipe_id FROM {new('recipe_version', 'recipe_id')})"
            f" OR r.id IN (SELECT recipe_id FROM {new('event', 'kind, recipe_id')} WHERE kind = 'tap' AND recipe_id IS NOT NULL) ORDER BY r.rowid",
            "SELECT json_extract(e.data, '$.look') AS look, l.theme, l.title, l.text_size, l.card_style, l.variant"
            f" FROM {new('event', 'id, kind, data')} e LEFT JOIN look l ON l.id = json_extract(e.data, '$.look')"
            " WHERE e.kind = 'look gardé' ORDER BY e.id DESC LIMIT 1",
            "SELECT * FROM session ORDER BY rowid",
            "SELECT name FROM pragma_table_info('session')",
            "SELECT \"from\" AS col, \"table\" AS parent FROM pragma_foreign_key_list('session')",
            "SELECT name FROM sqlite_master WHERE type = 'table'",
            "SELECT max(n) AS n FROM schema_version")
        return {"said": {r["who"]: r["n"] for r in who}, "recipes": recipes, "look": looks[0] if looks else None, "sessions": sessions,
                "columns": [c["name"] for c in columns], "leans": {r["col"]: r["parent"] for r in leans},
                "tables": {t["name"] for t in tables}, "schema": schema[0]["n"], "counts": counts(app, where)}
    return read


def tell(base: dict, found: dict) -> None:
    """The summary the owner is shown: counts and recipe titles, never a word of a message."""
    print(f"\nSince the baseline of {base['at']}:")
    print(f"- messages: {found['said'].get('elle', 0)} written there, {found['said'].get('chat', 0)} answers")
    titles = " · ".join(f"« {r['title']} » ({'new' if r['made'] else 'changed'}, {r['state']})" for r in found["recipes"])
    print(f"- recipes: {len(found['recipes'])}" + (f" — {titles}" if titles else ""))
    look = found["look"]
    if look is None:
        print("- look: none kept")
    elif look["look"] is None:
        print("- look: the look as built, put back (a return does not keep it)")
    else:
        worn = ", ".join(f"{k.replace('_', ' ')} {look[k]}" for k in ("theme", "title", "text_size", "card_style", "variant") if look[k])
        print(f"- look: one kept — {worn or 'as built'} (a return does not keep it)")
    print(f"- sign-ins: {len(found['sessions'])}, all kept by a return\n", flush=True)


def would_lose(base: dict, found: dict) -> dict:
    """What a return would take away, as the summary's stamp holds it: counts, titles, the look; never a message's words."""
    return {"baseline": base["bookmark"], "said": found["said"], "recipes": found["recipes"], "look": found["look"],
            "counts": {t: n for t, n in found["counts"].items() if t not in NOT_COMPARED}}


def stamp_summary(base: dict, found: dict) -> None:
    SHOWN.write_text(json.dumps({"at": dt.datetime.now(dt.timezone.utc).timestamp(), "lose": would_lose(base, found)}, indent=1))


def shown_lately(base: dict, found: dict) -> None:
    """Refuses a return whose summary nobody has just been shown, or that would lose something the summary did not hold."""
    then = json.loads(SHOWN.read_text()) if SHOWN.exists() else None
    first = "run `baseline summary`, read it (show it to him), then `baseline return --yes` within ten minutes. Nothing was returned"
    if then is None:
        die(f"no summary was shown since the last return: {first}")
    age = dt.datetime.now(dt.timezone.utc).timestamp() - then["at"]
    if not 0 <= age <= SHOWN_FRESH:
        die(f"the summary was shown more than ten minutes ago: {first}")
    if then["lose"] != json.loads(json.dumps(would_lose(base, found))):
        die(f"the copy has changed since the summary was shown — the one above is new: {first}")


def leaning(found: dict) -> dict[str, str]:
    """The columns of a sign-in that name another row, each with that row's table; or a stop, before anything is returned."""
    out = {}
    for col in found["columns"]:
        if col in SESSION_PLAIN:
            continue
        parent = found["leans"].get(col) or (col[:-3] if col.endswith("_id") else "")
        if parent not in found["tables"]:
            die(f"a sign-in has a column this script does not know, « {col} »: say what it names (SESSION_PLAIN) before a return. Nothing was returned")
        out[col] = parent
    return out


def newest_schema(app: Path) -> int:
    found = [int(n) for f in (app / "migrations").glob("*.sql") for n in re.findall(r"INSERT INTO schema_version \(n\) VALUES \((\d+)\)", f.read_text())]
    return max(found, default=0)


def sign_ins_back(app: Path, found: dict, leans: dict[str, str]) -> None:
    """The sign-ins of the save, written back whole or not at all: inserted; and one revoked since is revoked again."""
    sessions, cols = found["sessions"], found["columns"]
    for col, parent in leans.items():
        named = sorted({s[col] for s in sessions if s[col] is not None})
        if not named:
            continue
        there = {r["id"] for r in rows(app, REMOTE, f'SELECT id FROM "{parent}" WHERE id IN ({", ".join(map(literal, named))})')[0]}
        lost = sum(s[col] is not None and s[col] not in there for s in sessions)
        if lost:
            die(f"{lost} sign-in(s) lean on a row of « {parent} » that the return removed: no sign-in was written back")
    if sessions:
        lines = [f"INSERT OR IGNORE INTO session ({', '.join(cols)}) VALUES ({', '.join(literal(s[c]) for c in cols)});" for s in sessions]
        # A sign-in the baseline holds as live, and revoked since, would come back to life: it is revoked again.
        lines += [f"UPDATE session SET revoked_at = {literal(s['revoked_at'])} WHERE id = {literal(s['id'])} AND revoked_at IS NULL;"
                  for s in sessions if s["revoked_at"] is not None]
        with tempfile.TemporaryDirectory(prefix="tari-signins-") as tmp:
            sql = Path(tmp) / "sessions.sql"
            sql.write_text("\n".join(lines) + "\n")
            wrangler(app, "d1", "execute", "DB", *REMOTE, "--yes", "--file", str(sql))
    by_id = lambda s: s["id"]
    if sorted(rows(app, REMOTE, "SELECT * FROM session")[0], key=by_id) != sorted(sessions, key=by_id):
        die("the sign-ins read back are not those of the save")


def put_back(app: Path, yes: bool, only_tell: bool = False) -> None:
    """The save and the summary, always; then, with --yes and a summary shown just before, the return."""
    bound(app / "wrangler.jsonc")
    base = baseline()
    no_turn(app)
    found = save(app, since(base))
    tell(base, found)
    if only_tell:
        return stamp_summary(base, found)
    leans = leaning(found)
    age = dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(base["at"].replace("Z", "+00:00"))
    if age > dt.timedelta(days=KEPT_DAYS):
        die(f"the baseline is {age.days} days old, and Cloudflare keeps thirty: nothing was returned. The second road is the export of a night when the demo was filled")
    if newest_schema(app) != found["schema"]:
        die(f"the copy is at schema {found['schema']}, these migrations at {newest_schema(app)}: run this from the version the copy serves. Nothing was returned")
    if not yes:
        die("a return puts tari-db-test back to the baseline: show him what `baseline summary` says, then add --yes. Nothing was returned")
    shown_lately(base, found)
    no_turn(app)  # again: the save took a while
    # The sign-ins are read again, last of all: a device that signed in during the save is kept too.
    found["sessions"] = rows(app, REMOTE, "SELECT * FROM session ORDER BY rowid")[0]
    undo = "<the « previous_bookmark » of the restore's answer; if none is printed above, the restore itself may not have run>"
    SHOWN.unlink(missing_ok=True)  # one summary, one return
    try:
        # From here the copy may be at the baseline: whatever happens, what Cloudflare answered is printed, then how to undo.
        answer = wrangler(app, "d1", "time-travel", "restore", NAME, "--bookmark", base["bookmark"], "--json")
        print(answer.strip(), flush=True)
        undo = json.loads(answer)["previous_bookmark"]
        print(f"clean_test: returned to the baseline of {base['at']}", flush=True)
        wrangler(app, "d1", "migrations", "apply", "DB", *REMOTE)
        now = rows(app, REMOTE, "SELECT max(n) AS n FROM schema_version")[0][0]["n"]
        if now != found["schema"]:
            die(f"after the migrations the copy is at schema {now}, not {found['schema']}")
        sign_ins_back(app, found, leans)
        print(f"clean_test: schema {now}; {len(found['sessions'])} sign-in(s) kept", flush=True)
    except BaseException:
        print(f"clean_test: STOPPED after the return — the copy is NOT to be given back as it is. To undo the return: "
              f"wrangler d1 time-travel restore {NAME} --bookmark {undo}", file=sys.stderr)
        raise
    try:
        note(app)
    except BaseException:
        print(f"clean_test: the return is COMPLETE and the copy can be given back; only the new baseline was not noted: run `baseline note` "
              f"when the copy is quiet. Until then a return goes to the baseline of {base['at']}. To undo this one: "
              f"wrangler d1 time-travel restore {NAME} --bookmark {undo}", file=sys.stderr)
        raise
    print(f"clean_test: the demo is as new. To undo: wrangler d1 time-travel restore {NAME} --bookmark {undo}")


def selftest() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        cfg = Path(tmp) / "w.jsonc"
        good = '{ // c\n "env": { "test": { "d1_databases": [ { "database_name": "tari-db-test", "database_id": "%s" }, ] } } }' % DB_ID
        cfg.write_text(good); bound(cfg)
        for bad in (good.replace("tari-db-test", "tari-db"), good.replace(DB_ID, "00000000-0000-0000-0000-000000000000"),
                    '{"env": {"test": {"d1_databases": []}}}'):
            cfg.write_text(bad)
            r = subprocess.run([sys.executable, "-c", f"import sys; sys.path.insert(0, {str(Path(__file__).parent)!r}); import clean_test; clean_test.bound(__import__('pathlib').Path({str(cfg)!r}))"], capture_output=True)
            assert r.returncode == 1, bad
    for bad in ("yesterday", "2020-01-01T12:00:00"):
        r = subprocess.run([sys.executable, "-c", f"import sys; sys.path.insert(0, {str(Path(__file__).parent)!r}); import clean_test; clean_test.to_instant({bad!r})"], capture_output=True)
        assert r.returncode == 1, bad
    assert to_instant("2020-01-01T12:00:00.000Z")
    assert literal("l'été") == "'l''été'" and literal(None) == "NULL" and literal(3) == "3"
    known = {"columns": sorted(SESSION_PLAIN), "leans": {}, "tables": {"session", "phone"}}
    assert leaning(known) == {} and leaning({**known, "columns": ["id", "phone_id"]}) == {"phone_id": "phone"}
    real = Path(__file__).resolve().parent.parent / "app" / "wrangler.jsonc"
    bound(real)
    selftest_return()
    selftest_shown()
    print("clean_test selftest: ok")


def selftest_shown() -> None:
    """A return goes only on a summary shown in the last ten minutes that says what the return would lose."""
    import contextlib
    import io

    global SHOWN
    was, base = SHOWN, {"bookmark": "made-up"}
    found = {"said": {"elle": 2}, "recipes": [{"title": "Made up", "state": "publiée", "made": 1}], "look": None,
             "counts": {"message": 5, "wish": 0, "session": 3, "event": 40}}

    def refused(b: dict, f: dict) -> str:
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            try:
                shown_lately(b, f)
            except SystemExit:
                return said.getvalue()
        return ""

    with tempfile.TemporaryDirectory() as tmp:
        try:
            SHOWN = Path(tmp) / "summary-shown.json"
            assert "no summary was shown" in refused(base, found)
            stamp_summary(base, found)
            assert not refused(base, found)
            # A page seen, a device signed in: neither is lost by a return.
            assert not refused(base, {**found, "counts": {**found["counts"], "session": 4, "event": 41}})
            for other in ({**found, "said": {"elle": 3}}, {**found, "counts": {**found["counts"], "wish": 1}}, {**found, "look": {"look": "l"}}, {**found, "recipes": []}):
                assert "has changed since the summary" in refused(base, other), other
            assert "has changed since the summary" in refused({"bookmark": "another"}, found)
            old = json.loads(SHOWN.read_text())
            for age in (SHOWN_FRESH + 5, -60):
                SHOWN.write_text(json.dumps({**old, "at": dt.datetime.now(dt.timezone.utc).timestamp() - age}))
                assert "more than ten minutes ago" in refused(base, found)
        finally:
            SHOWN = was


def selftest_return() -> None:
    """What a return says and keeps when something goes wrong after it, with stand-ins for every call: nothing is reached."""
    import contextlib
    import io

    early, late = {"id": "a", "revoked_at": None}, {"id": "b", "revoked_at": None}

    def run(answer: str, note_fails: bool = False) -> tuple[bool, str, list]:
        kept: list = []
        found = {"sessions": [early], "schema": 5, "columns": ["id", "revoked_at"], "leans": {}, "tables": {"session"}}

        def a_note(app: Path) -> None:
            if note_fails:
                die("made up: the copy was written to")

        fakes = {
            "bound": lambda c: None, "no_turn": lambda a: None, "tell": lambda b, f: None, "newest_schema": lambda a: 5, "note": a_note,
            "baseline": lambda: {"bookmark": "made-up", "at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
            "since": lambda b: None, "save": lambda a, r: found, "wrangler": lambda a, *args: answer if "restore" in args else "",
            "rows": lambda a, w, q: [[{"n": 5}]] if "schema_version" in q else [[early, late]],
            "sign_ins_back": lambda a, f, l: kept.extend(f["sessions"]), "shown_lately": lambda b, f: None,
            "SHOWN": Path("made-up-folder-that-is-not-there") / "summary-shown.json",
        }
        was = {name: globals()[name] for name in fakes}
        said, stopped = io.StringIO(), False
        globals().update(fakes)
        try:
            with contextlib.redirect_stdout(said), contextlib.redirect_stderr(said):
                try:
                    put_back(Path("made-up"), True)
                except (SystemExit, ValueError, KeyError):
                    stopped = True
        finally:
            globals().update(was)
        return stopped, said.getvalue(), kept

    good = '{"previous_bookmark": "undo-here"}'
    stopped, said, kept = run(good)
    assert not stopped and "as new" in said and kept == [early, late], "a sign-in made during the save is kept"
    # An answer that cannot be read: what was answered is printed, and the copy is said not to be given back.
    for answer in ("not JSON: previous_bookmark undo-here", '{"other": 1}'):
        stopped, said, kept = run(answer)
        assert stopped and answer in said and "NOT to be given back" in said and not kept, said
    stopped, said, kept = run(good, note_fails=True)
    assert stopped and "the return is COMPLETE" in said and "NOT to be given back" not in said and "undo-here" in said, said
    root = Path(__file__).resolve().parent.parent
    r = subprocess.run([sys.executable, "-c", f"import sys; sys.path.insert(0, {str(Path(__file__).parent)!r}); import clean_test; clean_test.app_dir('.claude/worktrees-other/app')"], capture_output=True, text=True, cwd=root)
    assert r.returncode == 1 and "--app must be" in r.stderr, r.stderr


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("cmd", choices=["save", "restore", "baseline", "selftest"])
    p.add_argument("what", nargs="?", choices=["note", "summary", "return"], help="with baseline only")
    p.add_argument("--app", default="app")
    p.add_argument("--to")
    p.add_argument("--yes", action="store_true")
    a = p.parse_args()
    if a.cmd == "selftest":
        return selftest()
    if (a.cmd == "baseline") != (a.what is not None):
        die("usage: baseline note | summary | return --yes")
    app = app_dir(a.app)
    if a.cmd == "baseline":
        return note(app) if a.what == "note" else put_back(app, a.yes, only_tell=a.what == "summary")
    if a.cmd == "save":
        save(app)
        return
    if not a.to:
        die("restore needs --to")
    restore(app, a.to, a.yes)


if __name__ == "__main__":
    main()
