import type { SecurityEvent } from '@pengesa/core';
import { firstOf, type LineToFix, linesToFix } from '../events/summary/lines.ts';
import { code, table } from './markdown.ts';

const MAX_LINES = 20;
const MAX_ROUTES = 5;

function row({ at, count, rules, routes }: LineToFix): string[] {
  const { shown, more } = firstOf(routes, MAX_ROUTES);
  const list = shown.map(code).join(', ');
  return [
    code(at),
    String(count),
    [...rules].map(code).join(', '),
    more ? `${list} and ${more} more` : list,
  ];
}

/** The lines of the app that made the calls reported; empty when no event names one. */
export function linesSection(events: readonly SecurityEvent[]): string {
  const { title, lines, unknown } = linesToFix(events);
  if (!lines.length) return '';
  const { shown, more } = firstOf(lines, MAX_LINES);
  const notes = [
    more ? `${more} more lines with fewer events.\n` : '',
    unknown ? `Events of calls whose line is not known: ${unknown}.\n` : '',
  ];
  const body = table(['Line', 'Events', 'Rules', 'Routes'], shown.map(row));
  return [`## ${title}\n\n${body}\n`, ...notes].filter(Boolean).join('\n');
}
