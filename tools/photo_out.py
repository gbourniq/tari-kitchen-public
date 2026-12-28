#!/usr/bin/env python3
"""photo_out.py: the owner's command on a photo of the cook's chat: taken out, or put back.

    python3 tools/photo_out.py list --copy test|live [--file F]
    python3 tools/photo_out.py out  --copy test|live --photo ID --yes [--file F]
    python3 tools/photo_out.py back --copy test|live --photo ID --yes [--file F]
    python3 tools/photo_out.py --selftest

Settings, from the environment:
    TARI_LIVE_ADDRESS, TARI_TEST_ADDRESS             each copy's address, https://...
    TARI_OWNER_KEY_FILE, TARI_TEST_OWNER_KEY_FILE    for each copy, a secrets file outside the repository holding the
                                                     line OWNER_KEY=...   (--file F overrides it)

Why it exists: the cook takes a photo out of her chat herself, with « Retirer cette photo ». This writes the same event
for the day she asks the owner to do it. Nothing is deleted: the row and the stored files stay, and `back` undoes `out`.
While a photo is out it is not in her thread, at neither of its two addresses (large and small), not sent to the model,
and not listed for the next night's backup. A copy already in the backup's history stays there.

What it does, and nothing else:
  - `list`: the last twenty photos of the thread (id, hour in UTC, size, in or out, held by a recipe or not). No words;
  - `out` / `back`: one POST under the owner's key, only with `--yes`, which an agent passes after the owner has agreed.
    The site refuses `out` while the latest or published version of a recipe not withdrawn holds the photo, or while a
    turn is running. It refuses `back` while the online version of a published recipe names it, or when its file is gone;
  - the key is read from its file when it runs and never printed. No address it asks is shown either, since the key is
    part of it;
  - it asks those two addresses and no other, and follows no redirection.
"""
from __future__ import annotations

import argparse
import contextlib
import http.server
import io
import json
import os
import re
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

COPIES = {   # each copy: its address, and the path of the file holding its owner's key ("" when not set)
    "live": (os.environ.get("TARI_LIVE_ADDRESS", "https://<YOUR_DOMAIN>"), os.environ.get("TARI_OWNER_KEY_FILE", "")),
    "test": (os.environ.get("TARI_TEST_ADDRESS", "https://<YOUR_TEST_ADDRESS>"), os.environ.get("TARI_TEST_OWNER_KEY_FILE", "")),
}
KEY_NAME = "OWNER_KEY"
KEY = re.compile(r"[A-Za-z0-9_-]{43}")   # the shape app/src/wishes.ts, isHisKey, accepts
PHOTO = re.compile(r"[0-9a-f]{32}")
SAID = {
    ("out", "done"): "taken out of her thread; `back` puts it back\nA phone that has already shown it may keep a copy in its memory.",
    ("out", "again"): "was already out: nothing written",
    ("back", "done"): "back in her thread",
    ("back", "again"): "was not out: nothing written",
}


class Refused(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def read_key(path: Path) -> str:
    if not path.is_file():
        raise Refused(f"no key file {path}")
    found = [line[len(KEY_NAME) + 1:].strip() for line in path.read_text().splitlines() if line.startswith(f"{KEY_NAME}=")]
    if len(found) != 1 or not KEY.fullmatch(found[0]):
        raise Refused(f"{KEY_NAME} is missing from {path}, more than once, or not 43 URL-safe characters")
    return found[0]


def ask(base: str, key: str, path: str, method: str) -> tuple[int, dict]:
    """One request; what goes wrong is said without the address, which holds the key."""
    request = urllib.request.Request(f"{base}/o/{key}/{path}", method=method, data=b"" if method == "POST" else None,
                                     headers={"User-Agent": "tari-kitchen-scripts/1"})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=30) as r:
            status, body = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, body = e.code, e.read()
    except (urllib.error.URLError, OSError) as e:
        raise Refused(f"the site did not answer ({type(e).__name__})") from None
    try:
        answer = json.loads(body)
    except ValueError:
        answer = {}
    return status, answer if isinstance(answer, dict) else {}


def line(p: dict) -> str:
    size = f"{p['width']}x{p['height']}" if p.get("width") else "original"
    marks = [m for m, on in (("OUT", p.get("out")), ("held by a recipe", p.get("held"))) if on]
    return f"{p['id']}  {str(p['at'])[:16].replace('T', ' ')} UTC  {size}  {round(p['bytes'] / 1000)} kB{'  ' + ', '.join(marks) if marks else ''}"


def run(argv: list[str], copies: dict = COPIES) -> str:
    ap = argparse.ArgumentParser(prog="photo_out.py", allow_abbrev=False)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("list", "out", "back"):
        s = sub.add_parser(name, allow_abbrev=False)
        s.add_argument("--copy", required=True, choices=sorted(COPIES))
        s.add_argument("--file")
        if name != "list":
            s.add_argument("--photo", required=True)
            s.add_argument("--yes", action="store_true")
    ns = ap.parse_args(argv)
    if ns.cmd != "list":
        if not PHOTO.fullmatch(ns.photo):
            raise Refused("--photo is an id of 32 letters and figures, as `list` prints it")
        if not ns.yes:
            raise Refused("changes her thread: run it with --yes, once the owner has agreed")
    base, default = copies[ns.copy]
    named = ns.file or default
    if not named:
        raise Refused("no key file named: give --file, or set the copy's key-file variable (see the header of this script)")
    key = read_key(Path(named).expanduser())
    if ns.cmd == "list":
        status, answer = ask(base, key, "photos", "GET")
        if status != 200 or not isinstance(answer.get("photos"), list):
            raise Refused(f"{ns.copy} answered {status}: a key it does not know, or a version without this command")
        return "\n".join([f"photo_out: {ns.copy} — {len(answer['photos'])} photo(s), newest first", *map(line, answer["photos"])])
    status, answer = ask(base, key, f"photo/{ns.photo}/{ns.cmd}", "POST")
    if status == 200 and (ns.cmd, answer.get("tapped")) in SAID:
        return f"photo_out: {ns.copy} — {ns.photo} {SAID[ns.cmd, answer['tapped']]}"
    if status == 409 and answer.get("held"):
        raise Refused("a recipe's latest or published version holds this photo: it is taken off the recipe first")
    if status == 409 and answer.get("busy"):
        raise Refused("a turn is running: nothing written, run it again in a minute")
    if status == 409 and answer.get("resend"):
        raise Refused("not put back: a published recipe's page online names this photo, so it would be on her site again, "
                      "or its file is not there. She sends it again")
    raise Refused(f"{ns.copy} answered {status}: no such photo, a key it does not know, or a version without this command")


def selftest() -> int:
    fails: list[str] = []
    key, photo = "k" * 43, "ab" * 16
    seen: list[tuple[str, str, str]] = []
    answers: dict[tuple[str, str], tuple[int, dict]] = {}

    class Site(http.server.BaseHTTPRequestHandler):
        def answer(self) -> None:
            self.rfile.read(int(self.headers.get("content-length") or 0))
            seen.append((self.command, self.path, self.headers.get("user-agent", "")))
            status, body = answers.get((self.command, self.path.replace(key, "<key>")), (404, {}))
            raw = json.dumps(body).encode()
            self.send_response(status)
            if status == 302:
                self.send_header("location", "/elsewhere")
            self.send_header("content-length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        do_GET = do_POST = answer

        def log_message(self, *args) -> None:
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    with tempfile.TemporaryDirectory() as t:
        good, bad = Path(t) / "good.env", Path(t) / "bad.env"
        good.write_text(f"# made up for the selftest\n{KEY_NAME}={key}\n")
        bad.write_text(f"{KEY_NAME}={key[:42]}\n")
        copies = {"live": (base, str(good)), "test": (base, str(good))}
        out, back = ("POST", f"/o/<key>/photo/{photo}/out"), ("POST", f"/o/<key>/photo/{photo}/back")

        def refused(argv: list[str], why: str, words: str = "") -> None:
            try:
                with contextlib.redirect_stderr(io.StringIO()):
                    run(argv, copies)
            except (Refused, SystemExit) as e:
                if key in str(e) or words not in str(e):
                    fails.append(f"{why}: the key shown, or not said as « {words} »")
                return
            fails.append(f"not refused: {why}")

        refused(["out", "--copy", "test", "--photo", photo], "a write without --yes", "--yes")
        refused(["out", "--copy", "test", "--photo", "../export", "--yes"], "an id that is a path")
        refused(["out", "--copy", "prod", "--photo", photo, "--yes"], "an unknown copy")
        refused(["out", "--photo", photo, "--yes"], "no copy named")
        refused(["list", "--copy", "test", "--file", str(bad)], "a misshapen key", "43")
        refused(["list", "--copy", "test", "--file", str(Path(t) / "none.env")], "no key file")
        if seen:
            fails.append("the site was asked before the command was checked")
        answers["GET", "/o/<key>/photos"] = (200, {"photos": [
            {"id": photo, "at": "2020-01-01T18:04:05.000Z", "width": 1536, "height": 2048, "bytes": 812345, "original": 0, "out": 1, "held": 0},
            {"id": "cd" * 16, "at": "2020-01-01T18:01:00.000Z", "width": None, "height": None, "bytes": 2100, "original": 1, "out": 0, "held": 1}]})
        text = run(["list", "--copy", "test"], copies)
        if f"{photo}  2020-01-01 18:04 UTC  1536x2048  812 kB  OUT" not in text or "original  2 kB  held by a recipe" not in text or key in text:
            fails.append("list: not the two lines expected, or the key shown")
        for way, where in (("out", out), ("back", back)):
            for tapped in ("done", "again"):
                answers[where] = (200, {"tapped": tapped})
                if SAID[way, tapped] not in run([way, "--copy", "live", "--photo", photo, "--yes"], copies):
                    fails.append(f"{way}: « {tapped} » not said")
        for answer, words in (((409, {"held": True}), "recipe"), ((409, {"busy": True}), "turn is running"), ((404, {}), "404"),
                              ((302, {}), "302"), ((200, {}), "200")):
            answers[out] = answer
            refused(["out", "--copy", "test", "--photo", photo, "--yes"], f"an answer {answer}", words)
        answers[back] = (409, {"resend": True})
        refused(["back", "--copy", "test", "--photo", photo, "--yes"], "a return that would reach her site", "sends it again")
        if any(path == "/elsewhere" for _, path, _ in seen):
            fails.append("a redirection was followed")
        if {agent for _, _, agent in seen} != {"tari-kitchen-scripts/1"}:
            fails.append("another User-Agent")
        server.shutdown()
        server.server_close()
        refused(["list", "--copy", "test"], "a site that does not answer", "did not answer")
    for f in fails:
        print(f"photo_out selftest: {f}")
    print("photo_out selftest:", "ok" if not fails else f"{len(fails)} failed")
    return 1 if fails else 0


def main(argv: list[str]) -> int:
    if argv == ["--selftest"]:
        return selftest()
    try:
        print(run(argv))
    except Refused as e:
        print(f"photo_out: refused — {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
