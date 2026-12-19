// Request-layer signatures for SQL injection. They only flag: `O'Brien OR
// 1=1` in a comment field is harmless until it reaches a query unescaped,
// and the sink check decides that. Each pattern is linear-time and fuzzed
// by the ReDoS test.

const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bunion\b[\s(/*+]+(?:all[\s(/*+]+)?select\b/i, 'UNION SELECT'],
  [
    /['"`)\d]\s*(?:\|\||or|and|xor|&&)\s*\(?\s*['"`]?\w{1,40}['"`]?\s*(?:=|<|>|\blike\b|\bis\b|\bin\b)/i,
    'boolean condition after a quote or number',
  ],
  [/['"`]\s*(?:;|--|#|\/\*)/, 'quote followed by a statement end or a comment'],
  [
    /;\s*(?:drop|delete|insert|update|alter|create|truncate|exec|execute|shutdown|select)\b/i,
    'second statement',
  ],
  [
    /\b(?:pg_sleep|sleep|benchmark|waitfor\s+delay|dbms_pipe\.receive_message|randomblob)\s*\(?/i,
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
  [
    /\b(?:select|case)\b[\s\S]{0,80}?\b(?:from|when)\b[\s\S]{0,80}?\b(?:where|then)\b/i,
    'query fragment',
  ],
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
