-- 0003 — the door (design/architecture.md §3, §4, §5 and design/decisions.md): a phone's sign-in after a right code, and who
-- wrote what under /cuisine/. Add-only: nothing built by 0001 or 0002 is changed. The code itself is in no table — it
-- is a secret of the Worker — and the pause is derived from `essai` events, never stored.

-- One sign-in of a phone. sha256: of the random token the phone holds as a cookie, never the token. device: its user
-- agent. Revoked once, never deleted: a sign-in ends when the phone forgets the cookie or when he has it revoked.
CREATE TABLE session (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  device TEXT,
  revoked_at TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Anyone who types her code is « elle » to the app: every message of hers and every event written under /cuisine/
-- carries the sign-in it came in on. Empty on rows written before the door.
ALTER TABLE message ADD COLUMN session_id TEXT;
ALTER TABLE event ADD COLUMN session_id TEXT;

-- The pause counts `essai` rows by their time, and a `vue` or a `porte` is looked for within the last minute.
CREATE INDEX event_kind_at ON event (kind, at);

CREATE TRIGGER session_no_delete BEFORE DELETE ON session BEGIN SELECT RAISE(ABORT, 'no_delete'); END;

-- A sign-in is revoked once, and nothing else about it changes.
CREATE TRIGGER session_revoked_once BEFORE UPDATE ON session
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.sha256 IS NOT OLD.sha256 OR NEW.device IS NOT OLD.device OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'revoked_once'); END;

INSERT INTO schema_version (n) VALUES (3);
