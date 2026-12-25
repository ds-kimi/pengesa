import { SETTINGS_FILE } from '../../settings.ts';
import type { ForgeMap, MapWay } from '../types.ts';
import { byInterest, namedText, plural, told } from './words.ts';

/** Text from the app's own code, kept from ending its table cell or its code span. */
export const cell = (text: string): string =>
  text.replaceAll('|', '\\|').replaceAll('`', "'").replace(/\s+/g, ' ');

function row(way: MapWay): string {
  const what = way.answeredBy ? `answered by ${way.answeredBy}` : told(way);
  const checks = way.checks.map((name) => `\`${cell(name)}\``).join(', ');
  return `| \`${cell(way.id)}\` | ${cell(what)} | ${checks} | \`${cell(way.file)}:${way.line}\` |`;
}

const table = (ways: readonly MapWay[]) =>
  ['| Way in | May reach | Checks seen | Code |', '|---|---|---|---|', ...ways.map(row)].join('\n');

function unitLines(units: ForgeMap['units']): string[] {
  if (!units.length) return [];
  const list = units.map(
    ({ id, ways, lines, tokens }) =>
      `- ${id}: ${plural(ways.length, 'way')} in, ${plural(lines, 'line')}, about ${plural(tokens, 'token')}`,
  );
  return [`## Units of work`, list.join('\n')];
}

/** The map as a Markdown page, to read in a pull request or to hand to an agent. */
export function markdown(map: ForgeMap): string {
  const { app, read, ways, proxies, named, blind, units } = map;
  const first = byInterest(ways);
  const size = `${plural(read.files, 'file')}, ${plural(read.lines, 'line')}`;
  const before = proxies.map(
    ({ file, matcher }) =>
      `- \`${file}\` runs before ${matcher.map((m) => `\`${cell(m)}\``).join(', ') || 'every path'}`,
  );
  return `${[
    `# Map of ${cell(app.name)}`,
    `${[...app.frameworks, size].join(' · ')}. ${plural(ways.length, 'way')} in, ${ways.filter(({ calls }) => calls.length).length} of them may reach a dangerous call. "May" is meant: the map follows names in the code and runs nothing.`,
    ...(first.length ? [`## No check of the caller in sight`, table(first)] : []),
    ...(named ? [`Checks named in \`${SETTINGS_FILE}\`: ${cell(namedText(named))}.`] : []),
    `## Every way in`,
    table(ways),
    ...(before.length ? [before.join('\n')] : []),
    `## Not seen`,
    blind.map((line) => `- ${line}`).join('\n'),
    ...unitLines(units),
  ].join('\n\n')}\n`;
}
