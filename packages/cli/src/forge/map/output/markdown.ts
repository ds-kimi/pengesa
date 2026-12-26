import { SETTINGS_FILE } from '../../settings.ts';
import type { ForgeMap, MapWay } from '../types.ts';
import { byInterest, namedText, plural, told } from './words.ts';

/** Text from the app's own code, kept from ending its table cell or its code span. */
export const cell = (text: string): string =>
  text
    // A backslash before a `|` would undo the one that is put there.
    .replace(/\\(?=\|)/g, '\\ ')
    .replaceAll('|', '\\|')
    .replaceAll('`', "'")
    .replace(/\s+/g, ' ');

/**
 * What Markdown would read in a name: a tag, a link or a picture, emphasis
 * (`GET /a/*, GET /b/*` loses both stars), `&lt;`, and the addresses GitHub
 * makes a link of. A `_` between letters is one, and stays readable.
 */
const MARKS = /[<[\]*~]|(?<![^\W_])_|_(?![^\W_])|&(?=#?\w+;)|:(?=\/\/)|(?<=(?<!\w)www)\./gi;

/** Text of the app as Markdown shows it: a name stays what it is. */
export const plain = (text: string): string =>
  // The backslashes first: one of the name would undo the one put before a `<`.
  cell(text.replaceAll('\\', '\\\\')).replace(MARKS, '\\$&');

function table(ways: readonly MapWay[]): string {
  const rows = ways.map((way) => {
    const what = way.answeredBy ? `answered by ${way.answeredBy}` : told(way);
    const checks = way.checks.map((name) => `\`${cell(name)}\``).join(', ');
    return `| \`${cell(way.id)}\` | ${plain(what)} | ${checks} | \`${cell(way.file)}:${way.line}\` |`;
  });
  return ['| Way in | May reach | Checks seen | Code |', '|---|---|---|---|', ...rows].join('\n');
}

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
      `- \`${cell(file)}\` runs before ${matcher.map((m) => `\`${cell(m)}\``).join(', ') || 'every path'}`,
  );
  return `${[
    `# Map of ${plain(app.name)}`,
    `${[...app.frameworks, size].join(' · ')}. ${plural(ways.length, 'way')} in, ${ways.filter(({ calls }) => calls.length).length} of them may reach a dangerous call. "May" is meant: the map follows names in the code and runs nothing.`,
    ...(first.length ? [`## No check of the caller in sight`, table(first)] : []),
    ...(named ? [`Checks named in \`${SETTINGS_FILE}\`: ${plain(namedText(named))}.`] : []),
    `## Every way in`,
    table(ways),
    ...(before.length ? [before.join('\n')] : []),
    `## Not seen`,
    blind.map((line) => `- ${plain(line)}`).join('\n'),
    ...unitLines(units),
  ].join('\n\n')}\n`;
}
