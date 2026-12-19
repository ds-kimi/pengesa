import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';

export interface PathProbe {
  /** Permanent id. Never renamed or reused. */
  id: string;
  description: string;
  /** Matched against the canonical path in lower case. */
  pattern: RegExp;
}

/**
 * A segment without what a file system or a server in front may drop from
 * its end: a path parameter (`;x`), an NTFS stream name (`::$DATA`), what
 * follows a NUL, and trailing dots and spaces (Windows).
 */
function bare(segment: string): string {
  const cut = segment.search(/[;\0]|::\$/);
  let end = cut < 0 ? segment.length : cut;
  while (end > 0 && (segment[end - 1] === '.' || segment[end - 1] === ' ')) end--;
  return segment.slice(0, end);
}

function check(probe: PathProbe, request: NormalizedRequest): RuleMatch | undefined {
  // The canonical path is used so that `/a/..%2f.env` and `/.ENV` are the
  // same request as `/.env`, as they are to the file system behind a server.
  const segments = request.path.toLowerCase().split('/').map(bare);
  const path = `/${segments.filter(Boolean).join('/')}`;
  if (!probe.pattern.test(path)) return undefined;
  return { reason: probe.description, source: 'path', value: request.path };
}

/**
 * A rule for paths that are asked for only to find out what a server runs
 * or leaks. A Node application has no reason to serve them, and the request
 * tells nothing about the application either way; the value is in knowing
 * who is scanning.
 */
export function pathProbe(probe: PathProbe): Rule {
  return {
    id: probe.id,
    level: 'preview',
    phase: 'request',
    description: probe.description,
    check: (request) => check(probe, request),
  };
}
