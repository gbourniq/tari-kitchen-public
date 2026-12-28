-- 0009 — her memories (design/decisions.md). Add-only: one table, its two indexes and its two triggers;
-- nothing built by an earlier migration is changed. Hers alone: no page a visitor can open reads this table.

-- What she keeps of a dish for herself. One memory is several rows: the newest (the greatest id) is what it is now, and
-- each row holds it whole. souvenir: the memory's own id, 32 hex, the same in all its rows. recipe_id: the dish, whatever
-- becomes of it. how: dit · corrigé · retiré · remis. message_id, turn_id, session_id: where the row comes from.
CREATE TABLE souvenir (
  id INTEGER PRIMARY KEY,
  souvenir TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  text TEXT NOT NULL,
  how TEXT NOT NULL,
  message_id TEXT,
  turn_id TEXT,
  session_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX souvenir_souvenir ON souvenir (souvenir);
CREATE INDEX souvenir_recipe ON souvenir (recipe_id);

CREATE TRIGGER souvenir_no_delete BEFORE DELETE ON souvenir BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER souvenir_append_only BEFORE UPDATE ON souvenir BEGIN SELECT RAISE(ABORT, 'append_only'); END;

INSERT INTO schema_version (n) VALUES (9);
