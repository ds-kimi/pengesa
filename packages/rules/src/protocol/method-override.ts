import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';

const HEADERS = ['x-http-method-override', 'x-http-method', 'x-method-override'];

/** What an override may ask for; `TRACE`, `CONNECT` and made-up verbs are not. */
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

/**
 * Every override in the request. Which one a library honours when several
 * are sent differs from one library to the next, so each is looked at.
 */
function overrides(request: NormalizedRequest): Array<[name: string, value: string]> {
  const found: Array<[string, string]> = [];
  for (const name of HEADERS) {
    const value = request.headers.get(name);
    // Repeated headers arrive joined with a comma.
    for (const part of value?.split(',') ?? []) found.push([name, part]);
  }
  for (const [key, value] of request.query) if (key === '_method') found.push([key, value]);
  return found;
}

function check(request: NormalizedRequest): RuleMatch | undefined {
  for (const [key, value] of overrides(request)) {
    const source = key === '_method' ? 'query' : 'header';
    if (!METHODS.has(value.trim().toUpperCase()))
      return { reason: `${key} asks for a method no form needs`, source, key, value };
    // Libraries that honour an override do so for POST only, since that is
    // what an HTML form can send. On a GET it serves to get a write past a
    // proxy, a cache or a CSRF check that looks at the real method.
    if (request.method !== 'POST')
      return { reason: `${key} on a ${request.method} request`, source, key, value };
  }
  return undefined;
}

export const methodOverride: Rule = {
  id: 'protocol.method-override',
  level: 'preview',
  phase: 'request',
  description: 'A method override where none is legitimate: not on a POST, or to an odd method.',
  check,
};
