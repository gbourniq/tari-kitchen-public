#!/usr/bin/env python3
"""testrun.py: run the local copy of the app against the real model, with the Claude API key read from its file.

    TARI_ANTHROPIC_KEY_FILE=... python3 tools/testrun.py local --app <checkout> --commit SHA [--port N] [--state DIR]
    python3 tools/testrun.py --selftest

This is how a paid conversation trial is run: `wrangler dev --local --env test`, a real key, a local database. Each
message sent to the local site costs money on the key's account.

Why a script and not the Wrangler command itself: the command names the key file, and a coding agent's guard on
secrets stops such a command for approval each time. A committed script with one fixed, narrow job can be allowed
once, because what it does can be read.

What it may do, and nothing else:
  - read the file named by TARI_ANTHROPIC_KEY_FILE (a secrets file outside the repository, holding the line
    ANTHROPIC_API_KEY=...). No key path, key name or variable name is an argument. It never prints, writes or copies a
    value or the file;
  - `local`: run `wrangler dev --local --env test` of a checkout of this repository: the test environment on this
    machine, never `--remote`, never production, never a deploy;
  - a checkout is this repository's own folder or one of its `.claude/worktrees/<name>`, with nothing uncommitted
    under app/. Anything else is refused;
  - output passes through as the run writes it.
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY_VARIABLE = "TARI_ANTHROPIC_KEY_FILE"   # names the file; the key itself is never an argument of any process


class Refused(Exception):
    pass


def checkout(text: str, committed: bool = True) -> Path:
    """This repository's own folder, or one of its .claude/worktrees/<name> that git lists, with no tracked change
    under app/, so that what runs beside the key is code a commit vouches for."""
    p = Path(text).expanduser().resolve()
    if not (p == ROOT or (p.parent == ROOT / ".claude" / "worktrees" and p.name and p.is_dir())):
        raise Refused(f"not a checkout of this repository: {text}")
    if committed:
        listed = subprocess.run(["git", "-C", str(ROOT), "worktree", "list", "--porcelain"],
                                capture_output=True, text=True).stdout.splitlines()
        if f"worktree {p}" not in listed:
            raise Refused(f"not a worktree git lists: {text}")
        dirty = subprocess.run(["git", "-C", str(p), "status", "--porcelain", "--untracked-files=no", "--", "app"],
                               capture_output=True, text=True)
        if dirty.returncode or dirty.stdout.strip():
            raise Refused(f"uncommitted changes under {p}/app: commit them first")
    return p


def sha(text: str) -> str:
    if not re.fullmatch(r"[0-9a-f]{7,40}", text):
        raise Refused(f"--commit must be a commit's hex id: {text}")
    return text


def port(text: str) -> int:
    if not re.fullmatch(r"\d{4,5}", text) or not 1024 <= int(text) <= 65535:
        raise Refused(f"--port must be a number from 1024 to 65535: {text}")
    return int(text)


def state(text: str) -> str:
    p = Path(text).expanduser().resolve()
    tmp = [Path(tempfile.gettempdir()).resolve(), Path("/private/tmp").resolve()]
    if not any(t in p.parents for t in tmp):
        raise Refused(f"--state must be a folder under the system's temporary folder: {text}")
    return str(p)


def parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="testrun.py", allow_abbrev=False)
    ap.add_argument("--selftest", action="store_true")
    sub = ap.add_subparsers(dest="run")
    s = sub.add_parser("local", allow_abbrev=False)
    s.add_argument("--app", required=True)
    s.add_argument("--commit", required=True)
    s.add_argument("--port", default="8799")
    s.add_argument("--state", default=str(Path(tempfile.gettempdir()) / "tari-kitchen-local-state"))
    return ap


def plan(argv: list[str], key: Path, real: bool = True) -> tuple[list[str], Path]:
    """The argv to run and the folder to run it in; Refused on anything outside the one run."""
    ap = parser()
    ap.exit_on_error = False
    for a in ap._subparsers._group_actions[0].choices.values() if ap._subparsers else []:
        a.exit_on_error = False
    try:
        ns, rest = ap.parse_known_args(argv)
    except (argparse.ArgumentError, SystemExit) as e:
        raise Refused(f"arguments refused: {e}") from None
    if rest:
        raise Refused(f"unknown arguments: {' '.join(rest)}")
    if ns.run == "local":
        app = checkout(ns.app, real)
        wr = app / "app" / "node_modules" / ".bin" / "wrangler"
        if real and not (wr.is_file() and (app / "app" / "node_modules" / "wrangler") in wr.resolve().parents):
            raise Refused(f"no wrangler of its own package in {app}/app")
        argv_ = [str(wr), "dev", "--local", "--env", "test", "--port", str(port(ns.port)),
                 "--config", str(app / "app" / "wrangler.jsonc"), "--persist-to", state(ns.state),
                 "--env-file", str(key), "--var", f"DEPLOY_COMMIT:{sha(ns.commit)}"]
        return argv_, app
    raise Refused("say which run: local")


def clean_env(env: dict) -> dict:
    """The environment without what could inject code beside the key or point Wrangler elsewhere."""
    return {k: v for k, v in env.items()
            if not (k.startswith(("NODE_", "WRANGLER_", "CLOUDFLARE_", "CF_", "NPM_")) or k in ("LD_PRELOAD", "DYLD_INSERT_LIBRARIES"))}


def selftest() -> int:
    fails: list[str] = []
    fake = Path("/nonexistent/key.env")

    def refused(argv: list[str], why: str) -> None:
        try:
            plan(argv, fake)
        except Refused:
            return
        fails.append(f"not refused: {why}")

    refused([], "no run named")
    refused(["deploy"], "an unknown run")
    refused(["local", "--app", str(ROOT), "--commit", "abc1234", "--remote"], "--remote")
    refused(["local", "--app", str(ROOT), "--commit", "nothex!"], "a bad commit")
    refused(["local", "--app", str(ROOT), "--commit", "abc1234", "--port", "80"], "a low port")
    refused(["local", "--app", str(ROOT), "--commit", "abc1234", "--state", str(Path.home())], "state outside tmp")
    refused(["local", "--app", str(ROOT), "--commit", "abc1234", "--state", "/private/tmp"], "the temp root itself")
    refused(["local", "--app", str(ROOT / ".claude" / "worktrees" / "no-such-tree"), "--commit", "abc1234"], "an unlisted worktree")
    refused(["local", "--app", "/", "--commit", "abc1234"], "the root folder")
    refused(["local", "--ap", str(ROOT), "--commit", "abc1234"], "an abbreviated argument")
    # what a run would be, wherever the tools exist on this machine: test env, local, the key only as a path
    argv, _ = plan(["local", "--app", str(ROOT), "--commit", "abc1234"], fake, real=False)
    joined = " ".join(argv)
    for need in ("wrangler dev --local --env test", "--env-file /nonexistent/key.env", "DEPLOY_COMMIT:abc1234"):
        if need not in joined:
            fails.append(f"local run lacks: {need}")
    for never in (" deploy", "--remote", "production", " secret", "rollback"):
        if never in joined:
            fails.append(f"a run holds: {never}")
    if any(k in clean_env({"NODE_OPTIONS": "x", "WRANGLER_X": "x", "CLOUDFLARE_API_TOKEN": "x", "NODE_PATH": "x"})
           for k in ("NODE_OPTIONS", "WRANGLER_X", "CLOUDFLARE_API_TOKEN", "NODE_PATH")):
        fails.append("an injecting variable passes")
    for f in fails:
        print(f"testrun selftest: {f}")
    print("testrun selftest:", "ok" if not fails else f"{len(fails)} failed")
    return 1 if fails else 0


def main(argv: list[str]) -> int:
    if argv == ["--selftest"]:
        return selftest()
    named = os.environ.get(KEY_VARIABLE, "")
    key = Path(named).expanduser().resolve()
    try:
        run, cwd = plan(argv, key)
    except Refused as e:
        print(f"testrun: {e}", file=sys.stderr)
        return 2
    if not named or not key.is_file():
        print(f"testrun: set {KEY_VARIABLE} to the path of the key file (no file found)", file=sys.stderr)
        return 2
    os.chdir(cwd)
    os.execve(run[0] if os.path.isabs(run[0]) else shutil.which(run[0]), run, clean_env(dict(os.environ)))   # the run replaces this process: its output passes through, and stopping it stops the run
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
