import type { SecurityEvent } from '@pengesa/core';
import { pathOnly } from './stats.ts';

// A segment with "*" in it is not a valid pattern segment; widening it to a
// whole-segment wildcard keeps the snippet valid as pasted.
function patternFor(path: string): string {
  const segments = pathOnly(path)
    .split('/')
    .filter(Boolean)
    .map((segment) => (segment.includes('*') ? '*' : segment));
  return `/${segments.join('/')}`;
}

/**
 * The `allow` entry that stops these rules from acting on this path, for a
 * false positive. Narrow on purpose: one path, the rules that matched,
 * never a bare `{ path }` that would switch every rule off there.
 */
export function allowSnippet(event: SecurityEvent): string | undefined {
  const rules = [...new Set(event.findings.map((finding) => finding.ruleId))];
  if (!rules.length) return undefined;
  const list = rules.map((rule) => JSON.stringify(rule)).join(', ');
  return `{ path: ${JSON.stringify(patternFor(event.request.path))}, rules: [${list}] }`;
}
