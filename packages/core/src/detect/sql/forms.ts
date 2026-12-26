// An application that builds a query by hand, and a query builder that
// inlines values, both escape a value before writing it. The query then holds
// the escaped text, not the value. These are the ways that is done; a sink
// check looks for each of them, because escaping that is right for one kind
// of string is a way out of another (`\'` leaves a standard string, `''`
// after a backslash leaves an E string).

// The class at the end is control characters and halves of a surrogate pair, for JSON.
const NEEDS_ESCAPING = /['"`\\%_]|[^ -\ud7ff\ue000-\uffff]/;
const LIKE_SPECIAL = /[%_\\]/g;

/** What the escaping of MySQL drivers (`sqlstring`) writes for control characters. */
const CONTROLS: Readonly<Record<string, string>> = {
  '\0': '\\0',
  '\b': '\\b',
  '\t': '\\t',
  '\n': '\\n',
  '\r': '\\r',
  '\x1a': '\\Z',
};

const doubled = (text: string, quote: string) => text.replaceAll(quote, quote + quote);
const backslashesDoubled = (text: string) => text.replaceAll('\\', '\\\\');

/**
 * The value as it stands in the JSON an application writes again, as in
 * `'${JSON.stringify(req.body)}'`: a `"` or a line break next to the payload
 * changes the text.
 */
export const inJson = (text: string): string => JSON.stringify(text).slice(1, -1);

/**
 * The texts a query may hold for the value `text`: the value itself first,
 * then with quotes doubled (single, double, and the backtick of a MySQL or
 * SQLite name), with quotes and backslashes doubled (what `pg`
 * `escapeLiteral` writes), with a backslash before quotes and backslashes,
 * also with control characters as MySQL drivers write them, as JSON holds it, and with a backslash before the LIKE wildcards. The last one matters when
 * a search escapes `%` and `_` and nothing else: without it, one `%` in the
 * payload would be enough to hide the rest of it from the check. Only forms
 * that differ from the value are added.
 */
export function writtenForms(text: string): string[] {
  if (!NEEDS_ESCAPING.test(text)) return [text];
  const slashed = backslashesDoubled(text);
  const quoted = slashed.replaceAll("'", "\\'").replaceAll('"', '\\"');
  const forms = new Set([
    text,
    doubled(text, "'"),
    doubled(slashed, "'"),
    slashed.replaceAll("'", "\\'"),
    quoted,
    quoted.replace(/[^ -\uffff]/g, (c) => CONTROLS[c] ?? c),
    inJson(text),
    doubled(text, '"'),
    doubled(text, '`'),
    text.replace(LIKE_SPECIAL, '\\$&'),
    doubled(text.replace(LIKE_SPECIAL, '\\$&'), "'"),
  ]);
  return [...forms];
}

/**
 * The longest stretch of `text` that no escaping touches. Every written form
 * holds it unchanged, so a query without it holds none of them, and one
 * search answers for all.
 */
export function untouchedRun(text: string): string {
  let longest = '';
  for (const run of text.split(NEEDS_ESCAPING)) {
    if (run.length > longest.length) longest = run;
  }
  return longest;
}
