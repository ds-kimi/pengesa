import { SETTINGS_FILE } from '../../settings.ts';
import type { ForgeMap, MapCall, MapWay } from '../types.ts';
import { heading } from './heading.ts';
import { byInterest, namedText, plural, told } from './words.ts';

const FIRST = 8;
const WIDTH = 46;

function callLine({ call, file, line, built, via }: MapCall): string {
  const way = via.length ? `${via.join(' > ')} > ` : '';
  return `        ${way}${call}${built ? '  (text built from values)' : ''}  ${file}:${line}`;
}

/** One way in with the calls it may reach, the ones to read first on top. */
function detail(way: MapWay): string {
  const calls = [...way.calls].sort(
    (a, b) => Number(b.built ?? 0) - Number(a.built ?? 0) || a.via.length - b.via.length,
  );
  const more = calls.length > 2 ? [`        and ${plural(calls.length - 2, 'more call')}`] : [];
  return [
    `    ${`${way.id}  `.padEnd(WIDTH)}${way.file}:${way.line}`,
    ...calls.slice(0, 2).map(callLine),
    ...more,
  ].join('\n');
}

function row(way: MapWay): string {
  const what = way.answeredBy ? `answered by ${way.answeredBy}` : told(way) || '-';
  const checks = way.checks.length ? `  checks: ${way.checks.slice(0, 3).join(', ')}` : '';
  return `    ${`${way.id}  `.padEnd(WIDTH)}${what}${checks}`;
}

/** The ways in to read first, or nothing when every one shows a check. */
function lookFirst(ways: readonly MapWay[], all: boolean): string[] {
  const first = byInterest(ways);
  if (!first.length) return [];
  const shown = all ? first : first.slice(0, FIRST);
  const rest = first.length - shown.length;
  return [
    `  Look here first: ${plural(first.length, 'way')} in with no check of the caller in sight\n`,
    ...shown.map((way) => `${detail(way)}\n`),
    ...(rest ? [`    and ${rest} more: --all lists them\n`] : []),
  ];
}

/** The map for a terminal: what to look at first, then everything with `all`. */
export function summary(map: ForgeMap, all: boolean): string {
  const { ways, proxies, named, blind, units } = map;
  const first = lookFirst(ways, all);
  const parts = [heading(map), ...first];
  if (named) parts.push(`  Checks named in ${SETTINGS_FILE}: ${namedText(named)}\n`);
  else if (first.length)
    parts.push(`  Checks with names of your own? List them in ${SETTINGS_FILE}\n`);
  for (const { file, matcher, checks } of proxies) {
    const calls = checks.length ? ` and calls ${checks.slice(0, 3).join(', ')}` : '';
    parts.push(`  ${file} runs before ${matcher.join(', ') || 'every path'}${calls}\n`);
  }
  if (all && ways.length) parts.push('  Every way in\n', `${ways.map(row).join('\n')}\n`);
  parts.push(
    '  What this map does not see\n',
    `${blind.map((line) => `    ${line}`).join('\n')}\n`,
  );
  const largest = Math.max(0, ...units.map(({ tokens }) => tokens)).toLocaleString('en');
  if (units.length)
    parts.push(
      `  Work for agents: ${plural(units.length, 'unit')}, the largest about ${largest} tokens\n`,
    );
  return parts.join('\n');
}
