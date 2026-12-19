import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';

/**
 * Headers Next.js sets on its own internal hops, or on the response of a
 * middleware, and reads back as instructions: which path to render, whether
 * middleware already ran, which headers to override. Several of the
 * middleware bypasses of 2025 and 2026 start with one of them sent from
 * outside (docs/threat-model.md, "The middleware-bypass class").
 *
 * `x-middleware-subrequest` has its own rule, and `x-middleware-prefetch` and
 * `x-nextjs-data` are left out: the client router sends those.
 */
const EXACT = new Set([
  'x-middleware-invoke',
  'x-middleware-rewrite',
  'x-middleware-next',
  'x-middleware-redirect',
  'x-middleware-override-headers',
  'x-middleware-set-cookie',
  'x-middleware-skip',
  'x-now-route-matches',
  'x-matched-path',
]);

const PREFIXES = ['x-invoke-', 'x-middleware-request-'];

function isInternal(name: string): boolean {
  return EXACT.has(name) || PREFIXES.some((prefix) => name.startsWith(prefix));
}

function check(request: NormalizedRequest): RuleMatch | undefined {
  for (const [name, value] of request.headers) {
    if (isInternal(name))
      return {
        reason: `${name} is set by the framework, not by clients`,
        source: 'header',
        key: name,
        value,
      };
  }
  return undefined;
}

/**
 * Stays `preview` until it is measured on hosting platforms: some set these
 * headers on a legitimate hop between their router and the application (D1).
 */
export const internalHeader: Rule = {
  id: 'protocol.internal-header',
  level: 'preview',
  phase: 'request',
  description: 'A framework-internal header that arrives from the network.',
  check,
};
