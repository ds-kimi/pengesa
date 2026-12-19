import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

/**
 * The path is not among the request values, and it is where the classic use
 * is: `/files/a.php%00.png`. The canonical path is decoded until it stops
 * changing, so `%2500` is found as well.
 */
function inPath(request: NormalizedRequest): RuleMatch | undefined {
  return request.path.includes('\0')
    ? { reason: 'a NUL character in the path', source: 'path', value: request.rawPath }
    : undefined;
}

/**
 * No text a person types or a client library sends holds a NUL character.
 * It is sent to cut a string short in native code behind the application
 * (a file name check that sees `a.png`, an open that sees `a.php`).
 */
export const nullByte: Rule[] = valueRule({
  id: 'protocol.null-byte',
  description: 'A NUL character in the path or in a request value.',
  looksAt: (value) => (value.value.includes('\0') ? 'a NUL character' : undefined),
}).map((rule) =>
  rule.phase === 'request'
    ? { ...rule, check: (request, context) => inPath(request) ?? rule.check(request, context) }
    : rule,
);
