// Request-layer signatures for SQL injection. They only flag: `O'Brien OR
// 1=1` in a comment field is harmless until it reaches a query unescaped,
// and the sink check decides that.
//
// Each pattern is linear-time and fuzzed by the ReDoS test. What keeps them
// so: two whitespace runs never sit next to each other with only an optional
// piece between them. `\s*\(?\s*` is quadratic on a run of spaces;
// `\s*(?:\(\s*)?` is not.

const BOOLEAN = '(?:\\|\\||&&|\\b(?:or|and|xor)\\b)';
const COMPARE = '(?:=|<>|[<>]=?|\\blike\\b)';
const STATEMENT =
  '(?:drop|truncate|shutdown|select|attach|pragma|copy|exec(?:ute)?|delete\\s+from|insert\\s+into|update\\s+\\w+\\s+set|alter\\s+\\w+|create\\s+\\w+)';

const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bunion\b[\s(/*+]+(?:all[\s(/*+]+)?select\b/i, 'UNION SELECT'],
  [
    new RegExp(
      `['"\`]\\s*${BOOLEAN}\\s*(?:\\(\\s*)?(?:['"\`]\\w{0,40}['"\`]?|\\w{1,40})\\s*${COMPARE}`,
      'i',
    ),
    'condition after a quote',
  ],
  // After a number both sides have to be constants: "more than 100 and
  // price < 200" is a sentence, "1 or 1=1" is not.
  [
    new RegExp(
      `\\b\\d+\\s*(?:\\)\\s*)?${BOOLEAN}\\s*(?:\\(\\s*)?['"]?\\d+['"]?\\s*${COMPARE}\\s*['"]?\\d`,
      'i',
    ),
    'condition between constants after a number',
  ],
  // Only at the end of the value: `"x"; // note` in pasted code is everywhere.
  [/['"`]\s*(?:--|#|\/\*)\s*$/, 'quote followed by a comment that ends the value'],
  [new RegExp(`(?:['"\`)]|\\b\\d+)\\s*;\\s*${STATEMENT}\\b`, 'i'), 'second statement'],
  [
    /(?:\b(?:and|or|select|if|union|when|then)\b|[;'"(|,=])\s*(?:pg_sleep|sleep|benchmark|randomblob)\s*\(|\bwaitfor\s+delay\s+'/i,
    'time delay function',
  ],
  [
    /\b(?:information_schema|pg_catalog|pg_shadow|sqlite_master|mysql\.user|sysobjects|xp_cmdshell)\b/i,
    'system catalog or procedure',
  ],
  [
    /\b(?:load_file|into\s+(?:out|dump)file|extractvalue|updatexml|utl_http|lo_import)\b/i,
    'file or out-of-band function',
  ],
  [/\/\*!\d{0,6}|\/\*\*\/\s*\w/, 'comment used as a separator'],
  [/\(\s*select\b/i, 'subquery'],
  [/\bselect\s[^;]{0,80}?\sfrom\s+[\w."`]+\s+(?:where|limit|order|group|union|join)\b/i, 'query'],
  [/\bcase\s+when\b[^;]{1,80}?\bthen\b/i, 'CASE expression'],
];

/**
 * Says whether a string looks like an SQL injection attempt, and why.
 * Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeSqlInjection(value: string): string | undefined {
  if (value.length < 3) return undefined;
  for (const [pattern, reason] of SIGNATURES) {
    if (pattern.test(value)) return reason;
  }
  return undefined;
}
