-- 0001 — the skeleton's tables (design/architecture.md §5 and design/decisions.md): her key, her messages and photos, the turns and
-- what each took, every model call and its system prompt, the events, and the recipe with its versions that the
-- skeleton's save_draft writes. `card` and `wish` come with the spine (design/decisions.md).
-- Add-only (§14, « Migrations »): no DROP, DELETE, UPDATE, REPLACE, ALTER … DROP or RENAME — test/migrations.test.ts
-- refuses them. No CHECK on a list of words (a kind, a state): a CHECK cannot be changed later without rebuilding the
-- table, so the code holds the lists and the triggers below hold what moves.
-- Every table has `at`, the server's time of the insert, UTC, ISO 8601 to the millisecond with a final Z (§5).

CREATE TABLE schema_version (
  n INTEGER PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Her key and his: the SHA-256 only, never the key (§3, §4). who: elle · lui.
CREATE TABLE access_key (
  sha256 TEXT PRIMARY KEY,
  who TEXT NOT NULL,
  revoked_at TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One message, hers or the chat's; id made by her page, or by the server for the chat's. who: elle · chat.
-- fixed_id: the string id of a fixed line (design/conversation.md §7). photo_ids: JSON list, originals included.
CREATE TABLE message (
  id TEXT PRIMARY KEY,
  who TEXT NOT NULL,
  text TEXT NOT NULL,
  fixed_id TEXT,
  photo_ids TEXT NOT NULL DEFAULT '[]',
  turn_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX message_at ON message (at);
CREATE INDEX message_turn ON message (turn_id);

-- One stored image: a redrawn JPEG under photos/<sha256>.jpg, or an original under originals/<id> (original = 1).
-- type: the content type it came with; width and height read from the JPEG, null for an original.
CREATE TABLE photo (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  type TEXT NOT NULL,
  message_id TEXT,
  original INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX photo_message ON photo (message_id);

-- One answer to her messages. status: en cours · fait · échoué · coupé, forward only (trigger below).
CREATE TABLE turn (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ms INTEGER,
  error_kind TEXT,
  retry_of TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- One turn at a time, held by the database too: a second row « en cours » is refused (§6, « One turn at a time »).
CREATE UNIQUE INDEX turn_one_running ON turn (status) WHERE status = 'en cours';

-- One message a turn took.
CREATE TABLE turn_input (
  turn_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (turn_id, message_id)
);
CREATE INDEX turn_input_message ON turn_input (message_id);

-- Each distinct system prompt, kept once.
CREATE TABLE system_prompt (
  sha256 TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One call to Anthropic, one row per attempt: opened with its reservation before the call, closed once after it.
-- message_ids: the messages sent; tool_results: the tool results this call sent; reply: the whole answer as JSON —
-- never the request's text again (§5). status: the HTTP status of a refused attempt.
CREATE TABLE model_call (
  id TEXT PRIMARY KEY,
  turn_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  commit_sha TEXT,
  model TEXT NOT NULL,
  system_sha256 TEXT NOT NULL,
  message_ids TEXT NOT NULL,
  tool_results TEXT NOT NULL,
  reserved_micro INTEGER NOT NULL,
  reply TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cache_write_tokens INTEGER,
  cache_read_tokens INTEGER,
  cost_micro INTEGER,
  stop_reason TEXT,
  error_kind TEXT,
  status INTEGER,
  ms INTEGER,
  closed_at TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX model_call_at ON model_call (at);
CREATE INDEX model_call_turn ON model_call (turn_id);

-- Everything else captured (§12): kind, who, the ids it concerns, data as JSON, the device.
CREATE TABLE event (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  who TEXT,
  turn_id TEXT,
  recipe_id TEXT,
  card_id TEXT,
  data TEXT NOT NULL DEFAULT '{}',
  device TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX event_kind ON event (kind, id);

-- One recipe: the only pointer table. state: brouillon · publiée · retirée.
CREATE TABLE recipe (
  id TEXT PRIMARY KEY,
  slug TEXT,
  state TEXT NOT NULL,
  ever_published INTEGER NOT NULL DEFAULT 0,
  latest_version INTEGER NOT NULL,
  published_version INTEGER,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX recipe_slug ON recipe (slug) WHERE slug IS NOT NULL;

-- One version of a recipe's fields, n = 1, 2, … made_by: tool · tap.
CREATE TABLE recipe_version (
  recipe_id TEXT NOT NULL,
  n INTEGER NOT NULL,
  body TEXT NOT NULL,
  made_by TEXT NOT NULL,
  turn_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (recipe_id, n)
);

-- No row is ever deleted (§5): every table refuses DELETE.
CREATE TRIGGER schema_version_no_delete BEFORE DELETE ON schema_version BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER access_key_no_delete BEFORE DELETE ON access_key BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER message_no_delete BEFORE DELETE ON message BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER photo_no_delete BEFORE DELETE ON photo BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER turn_no_delete BEFORE DELETE ON turn BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER turn_input_no_delete BEFORE DELETE ON turn_input BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER system_prompt_no_delete BEFORE DELETE ON system_prompt BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER model_call_no_delete BEFORE DELETE ON model_call BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER event_no_delete BEFORE DELETE ON event BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER recipe_no_delete BEFORE DELETE ON recipe BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER recipe_version_no_delete BEFORE DELETE ON recipe_version BEGIN SELECT RAISE(ABORT, 'no_delete'); END;

-- The append-only tables refuse UPDATE too
CREATE TRIGGER schema_version_append_only BEFORE UPDATE ON schema_version BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER message_append_only BEFORE UPDATE ON message BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER photo_append_only BEFORE UPDATE ON photo BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER turn_input_append_only BEFORE UPDATE ON turn_input BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER system_prompt_append_only BEFORE UPDATE ON system_prompt BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER event_append_only BEFORE UPDATE ON event BEGIN SELECT RAISE(ABORT, 'append_only'); END;
CREATE TRIGGER recipe_version_append_only BEFORE UPDATE ON recipe_version BEGIN SELECT RAISE(ABORT, 'append_only'); END;

-- What moves moves forward. A turn: en cours → one end, never out of an end; its id and times never change.
CREATE TRIGGER turn_forward_only BEFORE UPDATE ON turn
WHEN NOT (OLD.status = 'en cours' AND NEW.status IN ('fait', 'échoué', 'coupé'))
  OR NEW.id IS NOT OLD.id OR NEW.started_at IS NOT OLD.started_at OR NEW.retry_of IS NOT OLD.retry_of
  OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'forward_only'); END;

-- A model call is closed once; what it was opened with never changes.
CREATE TRIGGER model_call_closed_once BEFORE UPDATE ON model_call
WHEN OLD.closed_at IS NOT NULL OR NEW.closed_at IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.turn_id IS NOT OLD.turn_id OR NEW.n IS NOT OLD.n
  OR NEW.commit_sha IS NOT OLD.commit_sha OR NEW.model IS NOT OLD.model
  OR NEW.system_sha256 IS NOT OLD.system_sha256 OR NEW.message_ids IS NOT OLD.message_ids
  OR NEW.tool_results IS NOT OLD.tool_results OR NEW.reserved_micro IS NOT OLD.reserved_micro
  OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'closed_once'); END;

-- A key is revoked once, and nothing else about it changes.
CREATE TRIGGER access_key_revoked_once BEFORE UPDATE ON access_key
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR NEW.sha256 IS NOT OLD.sha256 OR NEW.who IS NOT OLD.who OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'revoked_once'); END;

-- A recipe: latest_version and published_version never decrease, slug never changes once set, ever_published never
-- goes back.
CREATE TRIGGER recipe_forward_only BEFORE UPDATE ON recipe
WHEN NEW.latest_version < OLD.latest_version
  OR (OLD.published_version IS NOT NULL AND (NEW.published_version IS NULL OR NEW.published_version < OLD.published_version))
  OR (OLD.slug IS NOT NULL AND NEW.slug IS NOT OLD.slug)
  OR (OLD.ever_published = 1 AND NEW.ever_published = 0)
  OR NEW.id IS NOT OLD.id OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'forward_only'); END;

INSERT INTO schema_version (n) VALUES (1);
