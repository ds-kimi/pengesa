/** Names in brackets read from one field name: no application looks deeper. */
const MAX_DEPTH = 8;

/** The first matches of `pattern`: a name can be a megabyte of brackets. */
function firstOf(text: string, pattern: RegExp): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  for (const match of text.matchAll(pattern)) if (out.push(match) >= MAX_DEPTH) break;
  return out;
}

/**
 * A field name and the names in it: `sort[price]=asc` is `{ sort: { price } }`
 * to `qs`, and the application gets `price` alone as a key. So is `sort.price`
 * to Hono (`dot`) and to `qs` (`allowDots`).
 */
export function nameParts(name: string): string[] {
  if (!/[.[]/.test(name)) return [name];
  const inner = firstOf(name, /\[([^[\]]+)\]/g).map((m) => m[1] as string);
  const words = name.split(/[.[\]]+/, MAX_DEPTH);
  // What `qs` makes of brackets that do not close, or nest deeper than it goes, is one name.
  const rest = firstOf(name, /\[/g).map((m) => name.slice(m.index));
  const head = name.split('[', 1)[0] as string;
  return [...new Set([name, head, ...rest, ...inner, ...words])].filter(Boolean);
}
