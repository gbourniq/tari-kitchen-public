#!/usr/bin/env python3
"""films.py: put the films of « Mes vidéos » that stand ready in one folder into a copy's bucket, with no release.

  python3 tools/films.py show FOLDER            read the folder and say what would go; sends nothing
  python3 tools/films.py put test FOLDER        the test copy's bucket
  python3 tools/films.py put live FOLDER        the live site's: only for a film whose exact cut the owner has approved,
                                                and while the cook is not on the site; refused unless the test copy's
                                                list shows the very same films
  python3 tools/films.py off test|live PRINT    a film shown no more, one of the code's list too (its file stays).
                                                PRINT: its 64 letters, or the first 12 that `put` prints
  python3 tools/films.py selftest               offline, with a false Wrangler

Needs: Node, app/node_modules (Wrangler), a Cloudflare sign-in for Wrangler, and the buckets of app/wrangler.jsonc.

FOLDER holds every film to show, each as NAME.mp4, NAME.jpg (100 kB at most) and NAME.json: {"title", "day", "words"}.
Each name begins with a number, its place on the page, first to last (1-intro, 2-...). Among films of one day the site
draws the last written first, so the list is written in the reverse of the numbers. Run it again for later films, the
earlier ones still in the folder: what is there already is not sent twice, and a film of the same title takes the old
one's place. A film that was taken off does not come back: the run stops until it leaves the folder. One run at a time.

In order, so that no page ever names a film that is not there: every film held to the format rules by the site's own
check (app/scripts/video-check.mjs); the bucket's list read; the films and their pictures put, each read back and
compared; the new list held by the site's own rule; the list it replaces kept beside it under its day and time; the new
list put, read back, compared. Whatever stops it before the last step leaves the page's films as they were. It deletes
nothing and writes nothing but `videos/...` in the one bucket named; a picture that differs from the one there is
refused. The pages follow within five minutes.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUCKETS = {"test": "tari-files-test", "live": "tari-files"}
LIST = "videos/liste.json"
PICTURE_MAX = 100_000


class Stop(Exception):
    """Said to the one who runs it, and nothing after it is done."""


def run(args: list[str]) -> tuple[int, str]:
    done = subprocess.run(args, capture_output=True, text=True, cwd=ROOT, stdin=subprocess.DEVNULL)
    return done.returncode, done.stdout + done.stderr


class Bucket:
    def __init__(self, copy: str):
        self.name = BUCKETS[copy]

    def _r2(self, verb: str, key: str, *more: str) -> tuple[int, str]:
        return run([str(ROOT / "app/node_modules/.bin/wrangler"), "r2", "object", verb, f"{self.name}/{key}", *more,
                    "--jurisdiction", "eu", "--remote", "--config", str(ROOT / "app/wrangler.jsonc")])

    def get(self, key: str) -> bytes | None:
        """The object, None if the bucket says it has none; any other answer stops everything."""
        with tempfile.TemporaryDirectory() as d:
            file = Path(d) / "object"
            code, said = self._r2("get", key, "--file", str(file))
            if code == 0 and file.exists():
                return file.read_bytes()
            if code and "specified key does not exist" in said:
                return None
            raise Stop(f"{key} cannot be read in {self.name}: {said.strip()[-400:]}")

    def put(self, key: str, data: bytes, kind: str) -> None:
        if not key.startswith("videos/"):
            raise Stop(f"{key}: only videos/ is written")
        with tempfile.TemporaryDirectory() as d:
            file = Path(d) / "object"
            file.write_bytes(data)
            code, said = self._r2("put", key, "--file", str(file), "--content-type", kind)
        if code:
            raise Stop(f"{key} was not put in {self.name}: {said.strip()[-400:]}")
        if self.get(key) != data:
            raise Stop(f"{key}, read back from {self.name}, is not what was sent")


def check_rows(rows: list) -> None:
    """The list held by the rule the site reads it with."""
    with tempfile.TemporaryDirectory() as d:
        file = Path(d) / "liste.json"
        file.write_bytes(bytes_of(rows))
        check(file)


def bytes_of(rows: list) -> bytes:
    try:
        return (json.dumps(rows, ensure_ascii=False, indent=1) + "\n").encode()
    except UnicodeEncodeError as e:
        raise Stop("a broken character in a title or in the words") from e


def number(file: Path) -> int:
    begins = re.match(r"(\d{1,3})-", file.name)
    if not begins:
        raise Stop(f"{file.name}: its name begins with its place on the page, « 1-… »")
    return int(begins.group(1))


def check(file: Path) -> str:
    """The site's own check; it prints « ok » first, or each « no: »."""
    code, said = run(["node", str(ROOT / "app/scripts/video-check.mjs"), str(file)])
    if code or not said.startswith("ok\n"):
        raise Stop(f"{file.name}: {said.strip()[-600:]}")
    return said


def films_of(folder: Path) -> list[dict]:
    """The folder's films by name, each whole and right; one that is not, and nothing goes."""
    if not folder.is_dir():
        raise Stop(f"no such folder: {folder}")
    there = [f for f in folder.iterdir() if f.name != ".DS_Store"]
    names = {f.name for f in there}
    for f in there:
        if f.suffix not in (".mp4", ".jpg", ".json") or f.name.startswith(".") or f"{f.stem}.mp4" not in names:
            raise Stop(f"{f.name}: not one of a film's three files (a film not yet downloaded, another ending, or no film beside it)")
    films = sorted((f for f in there if f.suffix == ".mp4"), key=number)
    if len({number(f) for f in films}) != len(films):
        raise Stop("two films of the folder have the same number")
    found = []
    for film in films:
        picture, told = film.with_suffix(".jpg"), film.with_suffix(".json")
        for beside in (picture, told):
            if not beside.is_file():
                raise Stop(f"{film.name}: {beside.name} is not beside it")
        still = picture.read_bytes()
        if not still.startswith(b"\xff\xd8") or len(still) > PICTURE_MAX:
            raise Stop(f"{picture.name}: a JPEG of {PICTURE_MAX} bytes at most, this one {len(still)}")
        try:
            words = json.loads(told.read_text("utf-8"))
        except ValueError as e:
            raise Stop(f"{told.name}: not JSON ({e})") from e
        if not isinstance(words, dict) or set(words) != {"title", "day", "words"}:
            raise Stop(f"{told.name}: title, day and words, and nothing else")
        row = json.loads(check(film).splitlines()[1])
        data = film.read_bytes()
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise Stop(f"{film.name} changed while it was read")
        found.append({"row": {**row, **words}, "film": data, "picture": still, "name": film.name})
    if not found:
        raise Stop(f"no film in {folder}")
    for key in ("title", "sha256"):
        if len({f["row"][key] for f in found}) != len(found):
            raise Stop(f"two films of the folder have the same {key}")
    check_rows([f["row"] for f in found])
    today = dt.date.today().isoformat()
    for f in found:
        if f["row"]["day"] > today:
            raise Stop(f"{f['name']}: its day, {f['row']['day']}, has not come: the site would show it at once")
    return found


def is_off(there: object) -> bool:
    return isinstance(there, dict) and there.get("hors") is True


def same(there: object, row: dict) -> bool:
    """A row of the list that `row` takes the place of: never one that says a film is off."""
    return isinstance(there, dict) and not is_off(there) and (there.get("title") == row["title"] or there.get("sha256") == row["sha256"])


def offs(rows: list) -> set:
    return {r.get("sha256") for r in rows if is_off(r)}


def joined(old: list, rows: list[dict]) -> list:
    """The list's other rows as they stand, then the folder's films in the reverse of their names: 1-… is drawn first."""
    return [there for there in old if not any(same(there, r) for r in rows)] + rows[::-1]


def rows_in(name: str, was: bytes | None) -> list:
    if was is None:
        return []
    try:
        rows = json.loads(was)
    except ValueError as e:
        raise Stop(f"the list in {name} is not JSON: nothing is written over it") from e
    if not isinstance(rows, list):
        raise Stop(f"the list in {name} is not a list: nothing is written over it")
    return rows


def put_list(bucket: Bucket, was: bytes | None, rows: list, now: dt.datetime, held: bool = True) -> bool:
    if was is not None and json.loads(was) == rows:
        return False
    if held:
        check_rows(rows)
    elif len(bytes_of(rows)) > 64_000:
        raise Stop("the list would weigh more than the site reads")
    if was is not None:
        bucket.put(f"videos/liste-{now:%Y-%m-%dT%H-%M-%S}.json", was, "application/json")
    if bucket.get(LIST) != was:
        raise Stop("the list changed in the bucket meanwhile: nothing is written over it, run this again")
    try:
        bucket.put(LIST, bytes_of(rows), "application/json")
    except Stop as why:
        raise Stop(f"{why} (the new list may be there already: run this again)") from why
    return True


def put(bucket: Bucket, folder: Path, now: dt.datetime, demo: Bucket | None = None) -> None:
    films = films_of(folder)
    if demo is not None:
        tried = rows_in(demo.name, demo.get(LIST))
        for f in films:
            sha = f["row"]["sha256"]
            if f["row"] not in tried or sha in offs(tried) or demo.get(f"videos/{sha}.mp4") != f["film"] or demo.get(f"videos/{sha}.jpg") != f["picture"]:
                raise Stop(f"{f['name']}: the test copy does not show this very film, with this picture and these words; put it there first")
    was = bucket.get(LIST)
    if was is None:
        print(f"  no list yet in {bucket.name}: this is its first")
    old = rows_in(bucket.name, was)
    mine = [f["row"] for f in films]
    for f in films:
        if f["row"]["sha256"] in offs(old):
            raise Stop(f"{f['name']}: this film was taken off; take it out of the folder")
    for there in old:
        if isinstance(there, dict) and not is_off(there) and there.get("day") in {r["day"] for r in mine} and not any(same(there, r) for r in mine):
            raise Stop(f"« {there.get('title')} » is in the list, of the same day, and not in the folder: put it back there, or if another replaces it, take it off first: off … {str(there.get('sha256'))[:12]}")
    rows = joined(old, mine)
    check_rows(rows)
    for f in films:
        there = bucket.get(f"videos/{f['row']['sha256']}.jpg")
        if there is not None and there != f["picture"]:
            raise Stop(f"{f['name']}: another picture of this very film is there already; nothing is written over it")
    for f in films:
        for end, data, kind in (("mp4", f["film"], "video/mp4"), ("jpg", f["picture"], "image/jpeg")):
            key = f"videos/{f['row']['sha256']}.{end}"
            if bucket.get(key) == data:
                print(f"  there already · {f['name']} · {end}")
            else:
                bucket.put(key, data, kind)
                print(f"  put, read back, the same · {f['name']} · {end}")
    changed = put_list(bucket, was, rows, now)
    shown = sorted([r for r in rows if isinstance(r, dict) and r.get("sha256") not in offs(rows)][::-1], key=lambda r: r["day"], reverse=True)
    print(f"films: ok {bucket.name}, {len(shown)} in the list" + ("; the page follows within five minutes" if changed else "; the list was right already"))
    for r in shown:
        print(f"  {r['day']} · {r['title']} · {r['seconds']} s · {r['sha256'][:12]}")


def off(bucket: Bucket, sha: str, now: dt.datetime) -> None:
    if not re.fullmatch(r"[0-9a-f]{12,64}", sha):
        raise Stop("a print: its 64 letters, or its first 12 or more")
    was = bucket.get(LIST)
    rows = rows_in(bucket.name, was)
    prints = {r["sha256"] for r in rows if isinstance(r, dict) and str(r.get("sha256")).startswith(sha)}
    if len(prints) > 1 or (not prints and len(sha) != 64):
        raise Stop("no one film of the bucket's list begins so; for a film of the code's list, give its 64 letters")
    whole = prints.pop() if prints else sha
    put_list(bucket, was, [r for r in rows if not (isinstance(r, dict) and r.get("sha256") == whole)] + [{"sha256": whole, "hors": True}], now, held=False)  # a wrong row elsewhere never keeps a false film up
    print(f"films: ok {bucket.name}, that film is shown no more" + ("" if prints or whole != sha or any(isinstance(r, dict) and r.get("sha256") == whole for r in rows) else "; it was not in the bucket's list: right only for a film of the code's, look at the page"))


def selftest() -> None:
    global check
    real = check

    class Pretend(Bucket):
        def __init__(self) -> None:
            self.name, self.held, self.log, self.spoil = "pretend", {}, [], "\0"

        def get(self, key: str) -> bytes | None:
            return self.held.get(key)

        def put(self, key: str, data: bytes, kind: str) -> None:
            self.log.append(key)
            if key.endswith(self.spoil):
                raise Stop("spoilt")
            self.held[key] = data

    def fake(file: Path) -> str:
        if file.suffix == ".json":
            return "ok\n"
        data = file.read_bytes()
        return "ok\n" + json.dumps({"title": "…", "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "seconds": 9, "width": 720, "height": 1280, "day": "x", "words": ["…"]})

    def stops(what) -> bool:
        try:
            what()
        except Stop:
            return True
        return False

    now = dt.datetime(2020, 1, 1, 12, 0, 0)
    check = fake
    try:
        with tempfile.TemporaryDirectory() as d:
            folder = Path(d)

            def film(name: str, body: bytes, title: str) -> str:
                (folder / f"{name}.mp4").write_bytes(body)
                (folder / f"{name}.jpg").write_bytes(b"\xff\xd8" + body)
                (folder / f"{name}.json").write_text(json.dumps({"title": title, "day": "2020-01-01", "words": ["w"]}), "utf-8")
                return hashlib.sha256(body).hexdigest()

            def order(b: Bucket) -> list[str]:
                return [r["sha256"] for r in json.loads(b.get(LIST) or b"[]")]

            def need(true: bool, what: str) -> None:
                if not true:
                    raise SystemExit(f"films: selftest RED: {what}")

            b = Pretend()
            need(stops(lambda: put(b, folder, now)) and not b.log, "an empty folder sends nothing")
            one = film("1-a", b"one", "Un")
            put(b, folder, now)
            need(b.log == [f"videos/{one}.mp4", f"videos/{one}.jpg", LIST], "the files before the list")
            put(b, folder, now)
            need(len(b.log) == 3, "run again, nothing is sent")
            two, was = film("2-b", b"two", "Deux"), b.held[LIST]
            put(b, folder, now)
            need(order(b) == [two, one], "the first name is the last row")
            need(b.held["videos/liste-2020-01-01T12-00-00.json"] == was, "the list it replaces is kept")
            newer = film("1-a", b"one, better", "Un")
            put(b, folder, now)
            need(order(b) == [two, newer], "the same title takes the old one's place")
            need(f"videos/{one}.mp4" in b.held, "nothing is deleted")
            live = Pretend()
            put(live, folder, now, demo=b)
            need(order(live) == [two, newer], "live, once the test copy shows the same")
            (folder / "2-b.json").write_text(json.dumps({"title": "Deux", "day": "2020-01-01", "words": ["other"]}), "utf-8")
            sent = len(live.log)
            need(stops(lambda: put(live, folder, now, demo=b)) and len(live.log) == sent, "live refused when the test copy shows other words")
            (folder / "2-b.json").write_text(json.dumps({"title": "Deux", "day": "2020-01-01", "words": ["w"]}), "utf-8")
            kept = b.held.pop(f"videos/{two}.mp4")
            need(stops(lambda: put(live, folder, now, demo=b)), "live refused when the test copy has the row and not the film")
            b.held[f"videos/{two}.mp4"] = kept
            off(b, two[:12], now)
            need(json.loads(b.held[LIST])[-1] == {"sha256": two, "hors": True}, "a film taken off, by its first letters")
            need(stops(lambda: put(b, folder, now)) and two in offs(json.loads(b.held[LIST])), "a film taken off does not come back")
            need(stops(lambda: put(live, folder, now, demo=b)), "nor goes live")
            off(b, "f" * 64, now)
            need("f" * 64 in offs(json.loads(b.held[LIST])) and stops(lambda: off(b, "0" * 12, now)), "one of the code's list taken off")
            (folder / "2-b.mp4").rename(folder / ".2-b.mp4.icloud")
            need(stops(lambda: films_of(folder)), "a film not yet downloaded is not passed over")
            for left in (".2-b.mp4.icloud", "2-b.jpg", "2-b.json"):
                (folder / left).unlink()
            film("10-j", b"ten", "Dix")
            film("9-i", b"nine", "Neuf")
            need([f["name"] for f in films_of(folder)] == ["1-a.mp4", "9-i.mp4", "10-j.mp4"], "ten after nine")
            for name in ("10-j", "9-i"):
                for end in ("mp4", "jpg", "json"):
                    (folder / f"{name}.{end}").unlink()
            film("2-late", b"late", "Tard")
            (folder / "2-late.json").write_text(json.dumps({"title": "Tard", "day": "2099-01-01", "words": ["w"]}), "utf-8")
            need(stops(lambda: films_of(folder)), "a day that has not come")
            for end in ("mp4", "jpg", "json"):
                (folder / f"2-late.{end}").unlink()
            again = Pretend()
            again.held[LIST] = json.dumps([{"title": ""}, {"title": "Un", "sha256": "a" * 64}]).encode()
            check = lambda file: (_ for _ in ()).throw(Stop("wrong row"))
            off(again, "a" * 12, now)
            need("a" * 64 in offs(json.loads(again.held[LIST])), "a wrong row elsewhere does not keep a false film up")
            check = fake
            film("3-c", b"three", "Trois")
            listed, b.spoil = b.held[LIST], ".jpg"
            need(stops(lambda: put(b, folder, now)) and b.held[LIST] == listed, "a picture that fails leaves the list")
            b.spoil, b.held[LIST] = "\0", b"{"
            need(stops(lambda: put(b, folder, now)) and b.held[LIST] == b"{", "a list that cannot be read is not written over")
            (folder / "3-c.jpg").write_bytes(b"\xff\xd8" + b"0" * PICTURE_MAX)
            need(stops(lambda: films_of(folder)), "a picture too heavy")
            (folder / "3-c.jpg").unlink()
            need(stops(lambda: films_of(folder)), "no picture")
            need(stops(lambda: Bucket("test").put("photos/x", b"", "image/jpeg")), "nothing outside videos/")
    finally:
        check = real
    print("films: selftest ok")


def main(argv: list[str]) -> int:
    now = dt.datetime.now(dt.timezone.utc)
    try:
        if argv == ["selftest"]:
            selftest()
        elif len(argv) == 2 and argv[0] == "show":
            for f in films_of(Path(argv[1]).expanduser()):
                r = f["row"]
                print(f"  ok · {f['name']} · {r['title']} · {r['day']} · {r['seconds']} s · {r['bytes'] / 1e6:.1f} MB · {r['sha256']}")
        elif len(argv) == 3 and argv[0] == "put" and argv[1] in BUCKETS:
            put(Bucket(argv[1]), Path(argv[2]).expanduser(), now, demo=Bucket("test") if argv[1] == "live" else None)
        elif len(argv) == 3 and argv[0] == "off" and argv[1] in BUCKETS:
            off(Bucket(argv[1]), argv[2], now)
        else:
            print(__doc__)
            return 2
    except Stop as why:
        print(f"films: stopped: {why}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
