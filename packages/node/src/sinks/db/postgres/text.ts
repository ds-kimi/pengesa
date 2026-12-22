interface QueryLike {
  strings?: unknown;
  args?: unknown;
  text?: unknown;
}

// A query folded from a list of conditions is one fragment deeper for each.
const MAX_DEPTH = 1_000;

/** True for the query object a fragment such as `sql.unsafe(text)` is. */
function isFragment(value: unknown): value is QueryLike {
  return (
    typeof (value as { then?: unknown } | null)?.then === 'function' &&
    Array.isArray((value as QueryLike).strings)
  );
}

/**
 * What `sql({ total: sql.unsafe(text) })` writes besides parameters: the
 * fragments among the values of its rows. They follow the placeholder of the
 * helper, whose columns are not known here.
 */
function helperText(first: unknown, depth: number): string {
  const rows: unknown[] = Array.isArray(first) ? first : [first];
  const values = rows.flatMap((row) => (row && typeof row === 'object' ? Object.values(row) : []));
  const parts = values.filter((value) => isFragment(value) || isFragment(value?.[0]));
  return ['$0', ...parts.map((part) => partText(part, depth))].join(', ');
}

/** What the driver writes for one `${...}`: a list of fragments is joined with spaces. */
function partText(arg: unknown, depth: number): string {
  if (depth > MAX_DEPTH) return '$0';
  if (isFragment(arg)) return fromTemplate(arg, depth);
  const { build, first } = (arg ?? {}) as { build?: unknown; first?: unknown };
  if (typeof build === 'function') return helperText(first, depth + 1);
  if (!Array.isArray(arg) || !isFragment(arg[0])) return '$0';
  return arg.map((one) => ` ${partText(one, depth)}`).join('');
}

/**
 * The SQL of a query from its template: the literal parts, a placeholder
 * for each value, and the text of each fragment in place, since a fragment
 * is sent as SQL and not as a value.
 */
function fromTemplate(query: QueryLike, depth = 0): string {
  const strings = query.strings as string[];
  const args = Array.isArray(query.args) ? query.args : [];
  // `unsafe(text, values)`: one string, and the values are parameters.
  if (!('raw' in strings)) return strings.join('');
  let text = strings[0] ?? '';
  for (let i = 1; i < strings.length; i++) {
    text += partText(args[i - 1], depth + 1) + strings[i];
  }
  return text;
}

/**
 * The SQL a postgres.js query will send, or undefined when it cannot be
 * known yet (`sql.file`, whose text is read later). Version 4 builds the
 * text itself; version 3 only does so on the connection, so it is rebuilt
 * from the template there.
 */
export function queryText(query: unknown): string | undefined {
  const candidate = query as QueryLike | null | undefined;
  if (!Array.isArray(candidate?.strings) || !candidate.strings.length) return undefined;
  try {
    const built = candidate.text;
    if (typeof built === 'string') return built;
  } catch {
    // Building failed (a value the driver refuses): it will fail the same
    // way when the driver builds it, and the template is still worth a look.
  }
  return fromTemplate(candidate);
}
