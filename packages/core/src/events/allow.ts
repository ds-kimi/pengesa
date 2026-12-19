import type { AllowEntry } from '../config/types.ts';
import type { SecurityEvent } from './event.ts';

// A segment with "*" in it is not a valid pattern segment; widening it to a
// whole-segment wildcard keeps the entry valid as pasted.
function patternFor(path: string): string {
  const cut = path.search(/[?#]/);
  const segments = (cut < 0 ? path : path.slice(0, cut))
    .split('/')
    .filter(Boolean)
    .map((segment) => (segment.includes('*') ? '*' : segment));
  return `/${segments.join('/')}`;
}

/**
 * The `allow` entry that stops the rules of this event from acting on its
 * path, for a false positive. Narrow on purpose: one path, the rules that
 * matched, never a bare `{ path }` that would turn every rule off there.
 * Undefined for an event without findings.
 */
export function allowEntryFor(
  event: SecurityEvent,
): (AllowEntry & { path: string; rules: string[] }) | undefined {
  const rules = [...new Set(event.findings.map((finding) => finding.ruleId))];
  if (!rules.length) return undefined;
  return { path: patternFor(event.request.path), rules };
}

/** `entry` as config source text: `{ path: "/x", rules: ["a"] }`. */
export function allowSource(entry: { path: string; rules: readonly string[] }): string {
  const list = entry.rules.map((rule) => JSON.stringify(rule)).join(', ');
  return `{ path: ${JSON.stringify(entry.path)}, rules: [${list}] }`;
}
