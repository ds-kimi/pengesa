/**
 * True for a `pg` `Result`: the rows sit next to column metadata and the
 * type parser table, which the client did not write.
 */
function isPgResult(value: object): value is { rows: unknown[] } {
  const result = value as { rows?: unknown; fields?: unknown; command?: unknown };
  return Array.isArray(result.rows) && Array.isArray(result.fields) && 'command' in result;
}

/** True for a mysql2 column definition, which carries a character set. */
const isColumn = (field: unknown) =>
  Boolean(field) && typeof field === 'object' && 'characterSet' in (field as object);

/**
 * The rows of a driver's result wrapper, or `value` itself when it is not
 * one: a `pg` `Result` is read as its `rows`, mysql2's `[rows, fields]` as
 * `rows`. Anything else is walked as it is.
 */
export function unwrapResult(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (isPgResult(value)) return value.rows;
  if (Array.isArray(value) && value.length === 2 && Array.isArray(value[1])) {
    const fields = value[1] as unknown[];
    if (fields.length > 0 && fields.every(isColumn)) return value[0];
  }
  return value;
}
