import type { ForgeMap, MapWay } from '../types.ts';
import { plural } from './words.ts';

/** What was read and what was found, in three lines. */
export function heading({ app, read, ways }: ForgeMap): string {
  const count = (kind: MapWay['kind'], word: string) => {
    const n = ways.filter((way) => way.kind === kind).length;
    return n ? [plural(n, word)] : [];
  };
  const kinds = [
    ...count('route', 'route'),
    ...count('action', 'server action'),
    ...count('page', 'page'),
    ...count('job', 'job'),
    ...count('tool', 'tool'),
  ];
  const reaching = ways.filter(({ calls }) => calls.length);
  const title = [app.name, ...app.frameworks, `${plural(read.files, 'file')} read`].join(' · ');
  return `${title}\n\n  ${plural(ways.length, 'way')} into this app: ${kinds.join(', ') || 'none found'}\n  ${reaching.length} may reach a database, a file, a command or another server\n`;
}
