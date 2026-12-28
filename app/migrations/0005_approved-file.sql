-- What he approved is kept by the site (design/decisions.md): the SHA-256 of the variant's file as the
-- runner reported it with its pictures, written in the approval's row when the buttons are made, and read back by
-- the runner before a deploy. Add-only: one column, null for the approvals made before it.
ALTER TABLE approval ADD COLUMN variant_sha256 TEXT;

INSERT INTO schema_version (n) VALUES (5);
