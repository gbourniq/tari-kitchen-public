-- 0010 — the door's counts, the addresses of her kitchen and his links (design/decisions.md). Add-only:
-- three tables and one index; nothing built by an earlier migration is changed, and the code before it reads none of them.
--
-- THESE THREE ARE NOT APPEND-ONLY, ON PURPOSE: no trigger. They hold counts and prints of whoever comes to the site,
-- never a word, a photo or a recipe of hers. A reservation given back is deleted, and each night deletes what is past
-- (app/src/door-count.ts). They are in no nightly export.

-- One reservation: a try at the door, or a touch on « Je l'ai faite ». kind: porte · maison · passe · faite. who: a print
-- nobody can read back (app/src/visitor.ts), or a link's own. what: null, or the recipe's id. day: the Paris day.
CREATE TABLE comptage (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  who TEXT NOT NULL,
  what TEXT,
  day TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX comptage_day ON comptage (day, kind);

-- An address where her kitchen was opened, as a print: by which sign-in, and the last Paris day.
CREATE TABLE adresse (
  who TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  day TEXT NOT NULL
);

-- A link he sent her, by its SHA-256 alone; until: when it ends, 24 hours at most.
CREATE TABLE passe (
  sha256 TEXT PRIMARY KEY,
  until TEXT NOT NULL,
  at TEXT NOT NULL
);

INSERT INTO schema_version (n) VALUES (10);
