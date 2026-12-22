import { commands } from '../../code/parts.ts';
import { features, type Read } from '../../list.ts';
import { soon } from './names.ts';

const REFERENCE = 'docs/reference/cli.md';

/** The heading of a command, or of the first of its own commands. */
function headingOf(name: string, read: Read): string {
  const title = new RegExp(`^## (${name}\\b.*)$`, 'm').exec(read(REFERENCE))?.[1] ?? name;
  return title.replaceAll(' ', '-');
}

export function commandTable(read: Read): string {
  const known = commands(read).filter(([name]) => !['help', 'version'].includes(name));
  const rows = known.map(([name, text]) => {
    const owner = features(read).find((one) => one.commands?.includes(name));
    const link = `[\`${name}\`](${REFERENCE}#${headingOf(name, read)})`;
    return `| ${link} | ${text}${owner ? soon(owner) : ''} |`;
  });
  return ['| `npx pengesa` | |', '|---|---|', ...rows].join('\n');
}
