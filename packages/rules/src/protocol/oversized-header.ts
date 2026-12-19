import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';

/**
 * Longest value a header normally has. Node refuses a header block over
 * 16 kB in all (`--max-http-header-size`), so this only tells a padded
 * header from an ordinary one below that.
 */
const MAX_VALUE = 4096;

/** More names than a browser behind several proxies sends. */
const MAX_NAMES = 100;

/**
 * Headers that are long in honest traffic: cookies add up, a bearer token
 * can be a large JWT, a referrer is a whole URL, and Next's router state
 * grows with the depth of the page.
 */
const LONG_BY_NATURE = new Set([
  'cookie',
  'authorization',
  'proxy-authorization',
  'referer',
  'next-router-state-tree',
]);

function check(request: NormalizedRequest): RuleMatch | undefined {
  if (request.headers.size > MAX_NAMES)
    return { reason: `${request.headers.size} different headers`, source: 'header' };
  for (const [name, value] of request.headers) {
    if (value.length > MAX_VALUE && !LONG_BY_NATURE.has(name))
      return {
        reason: `${name} is ${value.length} characters long`,
        source: 'header',
        key: name,
        value,
      };
  }
  return undefined;
}

export const oversizedHeader: Rule = {
  id: 'protocol.oversized-header',
  level: 'preview',
  phase: 'request',
  description:
    'A header far longer than its kind ever is, or far more headers than a client sends.',
  check,
};
