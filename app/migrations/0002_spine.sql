-- 0002 — the spine's first migration (design/architecture.md §5 and design/decisions.md): the cards and the wishes, and
-- what was added for her memory and for the replay — `turn_recipe`, `call_settings`, `turn_context`, five columns on
-- `model_call` and the trigger that fixes them once the row is opened. Add-only: nothing built by 0001 is changed.
-- A version's `later` part lives in `recipe_version.body` (§5, « The body »), so it needs no column.

-- One card shown. kind: recette · retrait · remise. state: ouverte · faite · remplacée, forward only (trigger below).
-- version: the recipe's version the card is about. turn_id: the turn whose tool made it, null for a card made by a tap.
CREATE TABLE card (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  state TEXT NOT NULL,
  turn_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX card_recipe ON card (recipe_id, state);
CREATE INDEX card_turn ON card (turn_id);

-- One wish, or one message for him: her words verbatim. kind: souhait · pour Guillaume.
CREATE TABLE wish (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  summary TEXT NOT NULL,
  message_id TEXT,
  turn_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One recipe a turn touched (§5, « Which recipes a turn touched »). how: the tool's name, or tap — the first touch.
CREATE TABLE turn_recipe (
  turn_id TEXT NOT NULL,
  recipe_id TEXT NOT NULL,
  how TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (turn_id, recipe_id)
);
CREATE INDEX turn_recipe_recipe ON turn_recipe (recipe_id);

-- Each distinct set of a call's settings and tools, kept once (§5, « Replayable »).
CREATE TABLE call_settings (
  sha256 TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Each distinct live context — what the chat was told beside her messages — kept once.
CREATE TABLE turn_context (
  sha256 TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- What makes a call replayable: its run in the turn, its settings and context, the photos sent as images, and the
-- hash of the request as handed to the SDK. Nullable: the skeleton's rows carry none.
ALTER TABLE model_call ADD COLUMN run INTEGER;
ALTER TABLE model_call ADD COLUMN settings_sha256 TEXT;
ALTER TABLE model_call ADD COLUMN context_sha256 TEXT;
ALTER TABLE model_call ADD COLUMN photo_ids TEXT;
ALTER TABLE model_call ADD COLUMN request_sha256 TEXT;

CREATE TRIGGER card_no_delete BEFORE DELETE ON card BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER wish_no_delete BEFORE DELETE ON wish BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER turn_recipe_no_delete BEFORE DELETE ON turn_recipe BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER call_settings_no_delete BEFORE DELETE ON call_settings BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER turn_context_no_delete BEFORE DELETE ON turn_context BEGIN SELECT RAISE(ABORT, 'no_delete'); END;

CREATE TRIGGER wish_append_only BEFORE UPDATE ON wish BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER turn_recipe_append_only BEFORE UPDATE ON turn_recipe BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER call_settings_append_only BEFORE UPDATE ON call_settings BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER turn_context_append_only BEFORE UPDATE ON turn_context BEGIN SELECT RAISE(ABORT, 'append_only'); END;

-- A card: ouverte → faite or remplacée, never out of an end; nothing else about it changes.
CREATE TRIGGER card_forward_only BEFORE UPDATE ON card
WHEN NOT (OLD.state = 'ouverte' AND NEW.state IN ('faite', 'remplacée'))
  OR NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.recipe_id IS NOT OLD.recipe_id
  OR NEW.version IS NOT OLD.version OR NEW.turn_id IS NOT OLD.turn_id OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'forward_only'); END;

-- The five columns are set when the row is opened and never after (§5, « Replayable »).
CREATE TRIGGER model_call_replay_fixed BEFORE UPDATE ON model_call
WHEN NEW.run IS NOT OLD.run OR NEW.settings_sha256 IS NOT OLD.settings_sha256
  OR NEW.context_sha256 IS NOT OLD.context_sha256 OR NEW.photo_ids IS NOT OLD.photo_ids
  OR NEW.request_sha256 IS NOT OLD.request_sha256
BEGIN SELECT RAISE(ABORT, 'replay_fixed'); END;

-- The recipes the skeleton's turns already touched, from the versions they wrote; no stored row is changed.
INSERT OR IGNORE INTO turn_recipe (turn_id, recipe_id, how)
  SELECT turn_id, recipe_id, 'save_draft' FROM recipe_version WHERE turn_id IS NOT NULL ORDER BY at, n;

INSERT INTO schema_version (n) VALUES (2);
