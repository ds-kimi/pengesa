import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';

const QUERY_KEY = 'xdebug_session_start';
const COOKIE = /(?:^|;\s*)XDEBUG_SESSION=/i;

/**
 * No Node app runs Xdebug, so a request that asks for a session is a scanner
 * checking whether a PHP debugger is reachable. Query keys are compared
 * without case because PHP reads `$_GET` keys as sent, and scanners vary the
 * spelling.
 */
function check(request: NormalizedRequest): RuleMatch | undefined {
  for (const [key, value] of request.query) {
    if (key.toLowerCase() === QUERY_KEY)
      return { reason: 'asks to start an Xdebug session', source: 'query', key, value };
  }
  const cookie = request.headers.get('cookie');
  if (cookie && COOKIE.test(cookie))
    return { reason: 'carries an Xdebug session cookie', source: 'header', key: 'cookie' };
  return undefined;
}

export const xdebugProbe: Rule = {
  id: 'example.xdebug',
  level: 'preview',
  phase: 'request',
  description: 'A request that tries to start a PHP Xdebug session.',
  check,
};
