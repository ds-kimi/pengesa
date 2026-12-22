// Request-layer signatures for JavaScript code injection. They only flag:
// requiring the module that runs commands is a fine thing to write in a
// snippet on a forum and fatal in `new Function`, and only the sink knows
// which. Each pattern is linear-time and fuzzed by the ReDoS test.

const DANGER = '(?:require|process|eval|Function|import|globalThis|constructor)';

const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /\brequire\s*\(\s*['"`](?:node:)?(?:child_process|fs|net|vm|worker_threads)['"`]/,
    'require of a dangerous module',
  ],
  [/\bprocess\s*\.\s*(?:mainModule|binding|dlopen|exit|kill|env)\b/, 'process internals'],
  [
    /\bconstructor\s*(?:\.\s*constructor|\[\s*['"`]constructor['"`]\s*\])/,
    'Function reached through constructor',
  ],
  [/\bimport\s*\(\s*['"`]/, 'dynamic import'],
  [new RegExp(`['"\`][ \\t]*[;,)+][ \\t]*${DANGER}\\b`), 'string closed before code'],
  // Stops at the next `${`, which is tried on its own: a run of them is linear.
  [
    new RegExp(`\\$\\{(?:[^}$]|\\$(?!\\{)){0,200}\\b${DANGER}\\b`),
    'template substitution with code',
  ],
  [/\b(?:new\s+Function|eval)\s*\(/, 'code compiled at run time'],
];

/**
 * Says whether a string looks like a JavaScript code injection attempt,
 * and why. Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeCodeInjection(value: string): string | undefined {
  if (value.length < 6) return undefined;
  for (const [pattern, reason] of SIGNATURES) {
    if (pattern.test(value)) return reason;
  }
  return undefined;
}
