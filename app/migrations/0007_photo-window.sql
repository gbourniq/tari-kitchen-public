-- 0007 — the window of a dish (design/decisions.md). Add-only: one table, its index and its two triggers;
-- nothing built by an earlier migration is changed.

-- Where the dish stands in a photo, worked out by arithmetic (app/src/window.ts): numbers beside a photo, never a new
-- picture. sha256: the photo's, as in photo. method: the method's number; null for a row of his. sure: 0 is an answer like
-- another (the whole photo is shown), and its numbers are null. x, y, w, h: fractions of the photo; r: the roundness of
-- the corners, 0.5 an oval. crop_*: the part a recipe's page would show. tone: the dish's colour, #rrggbb, or null.
-- made_by: méthode · lui. The one that counts: the newest of lui, else the newest of the method in
-- the code — derived, never a column here (app/src/window-kept.ts).
CREATE TABLE photo_window (
  id INTEGER PRIMARY KEY,
  sha256 TEXT NOT NULL,
  method INTEGER,
  sure INTEGER NOT NULL,
  x REAL,
  y REAL,
  w REAL,
  h REAL,
  r REAL,
  crop_x REAL,
  crop_y REAL,
  crop_w REAL,
  crop_h REAL,
  tone TEXT,
  made_by TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX photo_window_sha256 ON photo_window (sha256);

CREATE TRIGGER photo_window_no_delete BEFORE DELETE ON photo_window BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER photo_window_append_only BEFORE UPDATE ON photo_window BEGIN SELECT RAISE(ABORT, 'append_only'); END;

INSERT INTO schema_version (n) VALUES (7);
