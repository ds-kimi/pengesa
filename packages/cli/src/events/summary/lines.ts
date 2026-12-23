import type { EventFinding, SecurityEvent } from '@pengesa/core';
import { pathOnly } from './stats.ts';

/** One line of the application with the dangerous calls it made. */
export interface LineToFix {
  at: string;
  count: number;
  rules: ReadonlySet<string>;
  /** `GET /api/search`, each once, in the order they came. */
  routes: ReadonlySet<string>;
}

export interface Lines {
  /** `2 lines to fix`. */
  title: string;
  /** The line with most events first. */
  lines: LineToFix[];
  /** Events about a call that name no line: of an older version, or not known for sure. */
  unknown: number;
}

/** Something to correct at a line. Of `input.untracked` only the size of the request is known. */
export const isAboutLine = ({ ruleId }: EventFinding): boolean => ruleId !== 'input.untracked';

type Counted = LineToFix & { rules: Set<string>; routes: Set<string> };

function add(lines: Map<string, Counted>, { request, findings }: SecurityEvent): void {
  const seen = new Set<string>();
  for (const finding of findings) {
    const { at, ruleId } = finding;
    if (!at || !isAboutLine(finding)) continue;
    const line = lines.get(at) ?? { at, count: 0, rules: new Set(), routes: new Set() };
    lines.set(at, line);
    line.rules.add(ruleId);
    line.routes.add(`${request.method} ${pathOnly(request.path)}`);
    if (!seen.has(at)) line.count++;
    seen.add(at);
  }
}

/** The events of a period by the line that made the call: hundreds of them are often two lines. */
export function linesToFix(events: readonly SecurityEvent[]): Lines {
  const lines = new Map<string, Counted>();
  let unknown = 0;
  for (const event of events) {
    add(lines, event);
    const calls = event.findings.filter(({ ruleId }) => /\.(?:sink|deny)$/.test(ruleId));
    if (calls.length && !calls.some(({ at }) => at)) unknown++;
  }
  const byCount = (a: LineToFix, b: LineToFix) => b.count - a.count || a.at.localeCompare(b.at);
  const title = `${lines.size} ${lines.size === 1 ? 'line' : 'lines'} to fix`;
  return { title, lines: [...lines.values()].sort(byCount), unknown };
}

/** The first `max` of `all`, and how many more there are. */
export function firstOf<T>(all: Iterable<T>, max: number): { shown: T[]; more: number } {
  const list = [...all];
  return { shown: list.slice(0, max), more: Math.max(0, list.length - max) };
}
