// What a migration may say (design/architecture.md §14, « Migrations »): add-only — new tables, indexes, columns, and
// triggers that only refuse; the one row each migration writes is its schema_version row. Anything else is refused:
// DROP, DELETE, an UPDATE of stored rows, REPLACE, ALTER … DROP or RENAME, a transaction, any other INSERT.

/** A migration's statements: comments dropped, split on `;` outside strings, a trigger's BEGIN … END kept whole. */
export function statements(sql: string): string[] {
  const out: string[] = [];
  let current = "";
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i]!;
    if (c === "'") {
      const end = sql.indexOf("'", i + 1);
      current += sql.slice(i, end + 1);
      i = end;
    } else if (c === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      current += " ";
    } else if (c === ";") {
      const text = current.replace(/\s+/g, " ").trim();
      if (/^CREATE TRIGGER /i.test(text) && !/\bEND$/i.test(text)) current += ";";
      else {
        if (text) out.push(text);
        current = "";
      }
    } else current += c;
  }
  const rest = current.replace(/\s+/g, " ").trim();
  if (rest) out.push(rest);
  return out;
}

const ALLOWED = [
  /^CREATE TABLE \w+ \(/i,
  /^CREATE (UNIQUE )?INDEX \w+ ON \w+ \(/i,
  /^ALTER TABLE \w+ ADD (COLUMN )?\w+/i,
  /^INSERT INTO schema_version \(n\) VALUES \(\d+\)$/i,
  // The one fill the design rules in (§5, « Which recipes a turn touched »): links derived from stored versions.
  /^INSERT OR IGNORE INTO turn_recipe \(turn_id, recipe_id, how\) SELECT turn_id, recipe_id, 'save_draft' FROM recipe_version WHERE turn_id IS NOT NULL ORDER BY at, n$/i,
  /^CREATE TRIGGER \w+ BEFORE (UPDATE|DELETE) ON \w+ (WHEN .+ )?BEGIN SELECT RAISE\(ABORT, '\w+'\); END$/i,
];

/** Why a statement is refused, or null when it is add-only. */
export function refusal(statement: string): string | null {
  if (/^ALTER TABLE .*\b(DROP|RENAME)\b/i.test(statement)) return "ALTER … DROP or RENAME";
  if (ALLOWED.some((pattern) => pattern.test(statement))) return null;
  return `not add-only: ${statement.slice(0, 60)}`;
}
