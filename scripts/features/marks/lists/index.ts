import { inWords, nodeVersions } from '../../code/versions.ts';
import { features, type Read } from '../../list.ts';
import { commandTable } from './commands.ts';
import { frameworkTable } from './frameworks.ts';
import { featureList, names } from './names.ts';

function drivers(read: Read): string {
  const all = features(read).flatMap((one) => one.drivers ?? []);
  return all.map((name) => `\`${name}\``).join(', ');
}

/** Set apart by empty lines, or Markdown takes the marks for the text of the first item. */
const block = (write: (read: Read) => string) => (read: Read) => `\n\n${write(read)}\n\n`;

/** The parts of a page that are written from the list and from the code. */
export const LISTS: Readonly<Record<string, (read: Read) => string>> = {
  features: block(featureList),
  names: block(names),
  frameworks: block(frameworkTable),
  commands: block(commandTable),
  drivers,
  node: (read) => inWords(nodeVersions(read)),
};
