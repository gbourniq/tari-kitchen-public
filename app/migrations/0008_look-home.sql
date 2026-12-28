-- 0008 — a look may name a home (design/decisions.md). Add-only: one column, empty in every row that
-- exists, and empty is today's home. The table's two triggers stand as they are: no look is ever changed or removed.
ALTER TABLE look ADD COLUMN home TEXT;

INSERT INTO schema_version (n) VALUES (8);
