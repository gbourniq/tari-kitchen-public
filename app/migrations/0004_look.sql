-- 0004 — the look as rows, and the approval behind a tap of his (design/decisions.md). Add-only:
-- two tables and their triggers; nothing built by an earlier migration is changed. 0003 is the spine's.

-- One look: the five settings' values and, at most, one stylesheet variant (app/src/look/). A value left null is the
-- look as built. proposed_by: elle (by the chat) · agent · lui. wish_id: the wish it answers, when it answers one.
-- The site's look is the one named by the newest event `look gardé` — derived, never a column here.
CREATE TABLE look (
  id TEXT PRIMARY KEY,
  theme TEXT,
  title TEXT,
  cover_recipe_id TEXT,
  text_size TEXT,
  card_style TEXT,
  variant TEXT,
  proposed_by TEXT NOT NULL,
  wish_id TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX look_wish ON look (wish_id);

-- One approval: what a button in his Telegram chat may do, once. Never the token, its SHA-256 only.
-- kind: décision (approve or refuse a wish's variant at one commit, 48 hours) · retour (put the old look back, 7 days).
-- décision: wish_id, commit_sha. retour: look_id (the look she kept, which the button undoes) and back_to (the look
-- before it; null is the look as built). used_as: what the one tap did. used_tap: the id of that tap, so the event it
-- writes is written by that tap alone.
CREATE TABLE approval (
  id TEXT PRIMARY KEY,
  token_sha256 TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  wish_id TEXT,
  commit_sha TEXT,
  look_id TEXT,
  back_to TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_as TEXT,
  used_tap TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX approval_wish ON approval (wish_id);

CREATE TRIGGER look_no_delete BEFORE DELETE ON look BEGIN SELECT RAISE(ABORT, 'no_delete'); END;
CREATE TRIGGER approval_no_delete BEFORE DELETE ON approval BEGIN SELECT RAISE(ABORT, 'no_delete'); END;

CREATE TRIGGER look_append_only BEFORE UPDATE ON look BEGIN SELECT RAISE(ABORT, 'append_only'); END;

-- An approval is used once: from unused to used, with what it did and by which tap; nothing else about it changes.
CREATE TRIGGER approval_used_once BEFORE UPDATE ON approval
WHEN OLD.used_at IS NOT NULL OR NEW.used_at IS NULL OR NEW.used_as IS NULL OR NEW.used_tap IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.token_sha256 IS NOT OLD.token_sha256 OR NEW.kind IS NOT OLD.kind
  OR NEW.wish_id IS NOT OLD.wish_id OR NEW.commit_sha IS NOT OLD.commit_sha OR NEW.look_id IS NOT OLD.look_id
  OR NEW.back_to IS NOT OLD.back_to OR NEW.expires_at IS NOT OLD.expires_at OR NEW.at IS NOT OLD.at
BEGIN SELECT RAISE(ABORT, 'used_once'); END;

INSERT INTO schema_version (n) VALUES (4);
