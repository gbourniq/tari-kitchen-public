-- He is told once (design/decisions.md, row 9): the row that lets a message to him go carries a key —
-- the cause, and the Paris day or the newest thing told of — and the database refuses a second row with the same key,
-- whatever the order two requests' clocks and writes fall in. Add-only: one index; the rows written before it carry no
-- key and are left as they are, and the older code, which writes none, still runs.
CREATE UNIQUE INDEX event_told_once ON event (json_extract(data, '$.key')) WHERE kind = 'prévenu';

INSERT INTO schema_version (n) VALUES (6);
