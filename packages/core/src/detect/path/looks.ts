// Request-layer signatures for path traversal. They only flag: one `../`
// in a pasted Markdown link is ordinary, so a single climb is not enough on
// its own. Each pattern is linear-time and fuzzed by the ReDoS test.

const CLIMB = /(?:^|[\\/])\.\.(?=[\\/]|$)/g;
const SENSITIVE =
  /(?:^|[\\/])(?:etc[\\/](?:passwd|shadow|hosts|group)|proc[\\/]self[\\/]|windows[\\/]win\.ini|boot\.ini|\.ssh[\\/]|\.aws[\\/]credentials|\.env(?:\.|$)|\.git[\\/]config|web-inf[\\/])/i;

const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\.\.;[\\/]/, '"..;/" segment'],
  [/%c0%ae|%c0%af|%c1%9c|%e0%80%ae/i, 'overlong UTF-8 encoding of a path character'],
  [/\.\.[\\/]\.\.[\\/]/, 'repeated ".." segments'],
  [/\.{4}[\\/]{2}/, '"....//" segment'],
  [/^file:\/\//i, 'file: URL'],
];

/**
 * Says whether a string looks like a path traversal attempt, and why.
 * Request layer: a match flags the request, it never blocks it.
 */
export function looksLikePathTraversal(value: string): string | undefined {
  if (value.length < 4) return undefined;
  for (const [pattern, reason] of SIGNATURES) {
    if (pattern.test(value)) return reason;
  }
  const sensitive = SENSITIVE.test(value);
  if (sensitive && value.match(CLIMB)) return '".." segment towards a sensitive file';
  if (sensitive && /^(?:[\\/]|[A-Za-z]:)/.test(value)) return 'absolute path of a sensitive file';
  return undefined;
}
