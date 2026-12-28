#!/usr/bin/env python3
"""pull.py: copy last night's export of the live site into a private backup repository, commit it and push it.

    TARI_LIVE_ADDRESS=... TARI_OWNER_KEY_FILE=... TARI_BACKUP_REPO=account/name python3 tools/pull.py

Run from the repository's top, once each morning, by whatever scheduler you have.

SETTINGS  TARI_LIVE_ADDRESS    the live site's address, https://...
          TARI_OWNER_KEY_FILE  a secrets file outside the repository, holding the line OWNER_KEY=...
          TARI_BACKUP_REPO     the backup's own private GitHub repository, account/name
          backup.path          a file beside this one: ONE line, the folder the backup is written into
WHERE  The backup NEVER enters this repository: not committed, not ignored, not there. It is written into a folder
    outside it, which is its own private repository. A path inside this repository, or around it, is refused before
    anything is fetched.
WHAT   It fetches last night's manifest.json through /o/<owner key>/export/<night>/..., then each file it lists (every
    byte count and SHA-256 checked before one of them is written) and each photo the folder has not got, checked one by
    one. Flat layout: manifest.json, tables/, recettes/, photos/, LAST, and a README written at the first run.
    A photo that cannot be fetched is reported and the run fails, but the tables are written all the same.
GIT    One commit a night in that repository, « chore: night <night> », then a push. Before EACH push it reads back
    that the remote is private (`gh repo view --json isPrivate`) and refuses to push if it is anything else.
    A photo the manifest marks `not_in_commit`, and any file past COMMIT_LIMIT, stays in the folder and out of the
    commit; the last lines say how many. While the folder is not a repository yet, nothing is committed, and it says so.
RED    No manifest for last night: nothing fetched, nothing written, exit 1.
It never deletes a file, and never prints or stores the key.

The night is the UTC date of the Worker's 02:00 cron, so the run must come after it.
Four settings a test gives, never the scheduler: TARI_PULL_ADDRESS (a 127.0.0.1 address only), TARI_PULL_KEY_FILE,
TARI_PULL_NIGHT, TARI_PULL_REMOTE (a local folder standing for the remote).
"""
from __future__ import annotations
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.request

ADDRESS = os.environ.get("TARI_LIVE_ADDRESS") or "https://<YOUR_DOMAIN>"
KEY_FILE = os.environ.get("TARI_OWNER_KEY_FILE", "")
KEY_NAME = "OWNER_KEY"
USER_AGENT = "tari-kitchen-scripts/1"
TOP = pathlib.Path.cwd()   # the run starts from the repository's top
BACKUP_PATH = pathlib.Path(__file__).resolve().with_name("backup.path")
REPO = os.environ.get("TARI_BACKUP_REPO") or "<YOUR_ACCOUNT>/<YOUR_PRIVATE_BACKUP_REPOSITORY>"
REMOTES = {f"https://github.com/{REPO}", f"https://github.com/{REPO}.git", *(f"git@{host}:{REPO}{end}" for host in ("github.com",) for end in ("", ".git"))}
# Past this a file stays out of the commit: a figure chosen to sit under what the Git host refuses for one file (the
# host's limit is not cited here). The Worker marks an original past the same figure in the manifest.
COMMIT_LIMIT = 45_000_000
FILE = re.compile(r"(tables/[a-z][a-z0-9_]*\.\d{4}\.jsonl|recettes/[a-z0-9-]+\.md)")
PHOTO = re.compile(r"photos/([0-9a-f]{64}\.jpg)|(originals/[0-9a-f]{32})")
README = """# The private backup

*Her nightly backup: every row of the kitchen's database and every photo she sent. Her private data — never published,
never made public, never copied anywhere else; no code lives here. Written only by `pull.py` of the tari-kitchen
repository, never by hand, and nothing is ever deleted.*

- `manifest.json` — the night, each file with its byte count and SHA-256, each table's row count, every photo's key and hash.
- `tables/<table>.<part>.jsonl` — every row of every table, one JSON object a line, in creation order.
- `recettes/<slug or id>.md` — one file a recipe, to open and read.
- `photos/<sha256>.jpg`, `photos/originals/<id>` — her photos. One the manifest marks `not_in_commit` is in this folder
  and in the bucket, not in a commit: too large for the host.
- `LAST` — the night last pulled. One commit a night, `chore: night <night>`: an older night is that commit.

What restores from it: `sh app/scripts/restore.sh <night> restore`, in the tari-kitchen repository (its design/architecture.md).
"""


class Stop(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):   # the key is in the address: never carried to another one
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def run(*cmd: str, cwd: pathlib.Path, stdin: str | None = None) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(list(cmd), cwd=cwd, capture_output=True, text=True, input=stdin)
    except OSError as e:
        return subprocess.CompletedProcess(cmd, 127, "", type(e).__name__)


def backup_folder() -> pathlib.Path:
    """The folder of backup.path's one line; never this repository, a folder of it, or one around it."""
    try:
        lines = [ln.strip() for ln in BACKUP_PATH.read_text(encoding="utf-8").splitlines()]
    except OSError:
        raise Stop("no backup.path beside this script: the backup's folder is not named") from None
    line = next((ln for ln in lines if ln and not ln.startswith("#")), "")
    if not line:
        raise Stop("backup.path names no folder")
    folder = (TOP / pathlib.Path(line).expanduser()).resolve()
    here = BACKUP_PATH.parent
    own = run("git", "rev-parse", "--show-toplevel", cwd=here).stdout.strip()
    repos = {TOP.resolve(), pathlib.Path(own).resolve() if own else here}
    top = run("git", "rev-parse", "--show-toplevel", cwd=TOP).stdout.strip()
    common = run("git", "rev-parse", "--path-format=absolute", "--git-common-dir", cwd=TOP).stdout.strip()
    repos |= {pathlib.Path(p).resolve() for p in (top, str(pathlib.Path(common).parent) if common else "") if p}
    for repo in repos:
        if folder == repo or repo in folder.parents or folder in repo.parents:
            raise Stop(f"{folder} is inside this repository, or around it: her backup never enters this tree (backup.path)")
    return folder


def read_key() -> str:
    named = os.environ.get("TARI_PULL_KEY_FILE") or KEY_FILE
    if not named:
        raise Stop("no key file named: set TARI_OWNER_KEY_FILE")
    path = pathlib.Path(named).expanduser()
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError as e:
        raise Stop(f"cannot read the key's file ({type(e).__name__})") from None
    key = next((ln.split("=", 1)[1].strip() for ln in lines if ln.startswith(KEY_NAME + "=")), "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", key):
        raise Stop(f"{KEY_NAME} is missing from the key's file, or is not 43 URL-safe characters")
    return key


def get(url: str) -> tuple[int, bytes]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with OPENER.open(request, timeout=120) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except (urllib.error.URLError, OSError) as e:
        raise Stop(f"no answer ({type(e).__name__})") from None


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def photo_path(key: str) -> pathlib.Path:
    m = PHOTO.fullmatch(key)
    if not m:
        raise Stop(f"a photo's key of another shape: {key}")
    return pathlib.Path("photos") / (m.group(1) or m.group(2))


def write(path: pathlib.Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")   # never committed: commit() leaves every *.tmp out
    tmp.write_bytes(data)
    tmp.replace(path)


def commit(folder: pathlib.Path, night: str, kept_out: set[str]) -> tuple[bool, int]:
    """One commit a night, then the push, only to a remote read back as private. Returns (ok, files kept out)."""
    files = [p for p in sorted(folder.rglob("*")) if p.is_file() and ".git" not in p.relative_to(folder).parts and p.suffix != ".tmp"]
    large = {p.relative_to(folder).as_posix() for p in files if p.stat().st_size > COMMIT_LIMIT} | kept_out
    if not (folder / ".git").exists():
        print("not a repository yet: nothing committed anywhere — one copy in the bucket, one on this machine, none off it")
        return True, len(large)
    names = [p.relative_to(folder).as_posix() for p in files]
    added = run("git", "add", "--pathspec-from-file=-", cwd=folder, stdin="\n".join(n for n in names if n not in large) + "\n")
    if added.returncode != 0:
        print("commit: git add failed — nothing committed")
        return False, len(large)
    if run("git", "diff", "--cached", "--quiet", cwd=folder).returncode != 0:
        if run("git", "commit", "-q", "-m", f"chore: night {night}", cwd=folder).returncode != 0:
            print("commit: failed — the files are in the folder, not in a commit")
            return False, len(large)
        print(f"commit: chore: night {night}")
    else:
        print("commit: nothing new")
    # The push: the remote must be this backup's own repository, and private as read back now.
    remote = run("git", "remote", "get-url", "origin", cwd=folder).stdout.strip()
    stand_in = os.environ.get("TARI_PULL_REMOTE", "")
    if stand_in and not stand_in.startswith("/"):
        raise Stop("TARI_PULL_REMOTE is a test's setting: a local folder only")
    if remote not in REMOTES and not (stand_in and remote == stand_in):
        print(f"push: refused — the folder's origin is not {REPO}; committed here, not pushed")
        return False, len(large)
    seen = run("gh", "repo", "view", REPO, "--json", "isPrivate", cwd=folder)
    try:
        private = seen.returncode == 0 and json.loads(seen.stdout)["isPrivate"] is True
    except (ValueError, KeyError, TypeError):
        private = False
    if not private:
        print(f"push: refused — {REPO} was not read back as private; committed here, not pushed")
        return False, len(large)
    if run("git", "push", "-q", "origin", "HEAD", cwd=folder).returncode != 0:
        print("push: failed — committed here; the next run pushes it")
        return False, len(large)
    print("push: done")
    return True, len(large)


def pull() -> int:
    folder = backup_folder()
    address = os.environ.get("TARI_PULL_ADDRESS") or ADDRESS
    if address != ADDRESS and not re.fullmatch(r"http://127\.0\.0\.1:\d+", address):
        raise Stop("TARI_PULL_ADDRESS is a test's setting: a 127.0.0.1 address only")
    night = os.environ.get("TARI_PULL_NIGHT") or dt.datetime.now(dt.timezone.utc).date().isoformat()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", night):
        raise Stop("a night is written YYYY-MM-DD")
    base = f"{address}/o/{read_key()}"

    status, body = get(f"{base}/export/{night}/manifest.json")
    if status != 200:
        print(f"no manifest for {night} (HTTP {status}): nothing fetched, nothing written")
        return 1
    manifest = json.loads(body)
    if manifest.get("night") != night:
        raise Stop(f"the manifest names the night {manifest.get('night')}, not {night}")

    files: dict[str, bytes] = {}
    for f in manifest["files"]:
        if not FILE.fullmatch(f["path"]):
            raise Stop(f"a file of another shape: {f['path']}")
        status, data = get(f"{base}/export/{night}/{f['path']}")
        if status != 200 or len(data) != f["bytes"] or sha256(data) != f["sha256"]:
            raise Stop(f"{f['path']} does not match the manifest (HTTP {status}, {len(data)} bytes): nothing written")
        files[f["path"]] = data

    fetched, missing, kept_out = 0, [], set()
    for p in manifest["photos"]:
        path = photo_path(p["key"])
        if p.get("not_in_commit"):
            kept_out.add(path.as_posix())
        have = folder / path
        if have.is_file() and have.stat().st_size == p["bytes"]:
            continue   # it crossed once; restore.sh checks every photo's hash before a restore
        status, data = get(f"{base}/photo/{p['id']}")
        if status != 200 or sha256(data) != p["sha256"]:
            missing.append(f"{p['key']} (HTTP {status})")
            continue
        write(have, data)
        fetched += 1

    for path, data in files.items():
        write(folder / path, data)
    write(folder / "manifest.json", body)
    write(folder / "LAST", (night + "\n").encode())
    if not (folder / "README.md").exists():
        write(folder / "README.md", README.encode())
    rows = sum(manifest["tables"].values())
    ok, out = commit(folder, night, kept_out)
    print(f"pulled {night}: {len(files)} files, {rows} rows, {fetched} new photos of {len(manifest['photos'])}, {out} kept out of the commit")
    for m in missing:
        print(f"photo not fetched: {m}")

    status, state = get(f"{base}/sante")   # the site's state, under the owner's key
    try:
        print(f"alertes unseen: {json.loads(state)['alertes_unseen']}")
    except (ValueError, KeyError, TypeError):
        print(f"alertes unseen: not read (HTTP {status})")
    return 0 if ok and not missing else 1


def main() -> int:
    try:
        code = pull()
    except Stop as e:
        print(f"tari-pull: {e}")
        code = 1
    except Exception as e:   # its name alone; the owner is still told that the copy did not arrive
        print(f"tari-pull: stopped ({type(e).__name__})")
        code = 1
    return code


if __name__ == "__main__":
    sys.exit(main())
