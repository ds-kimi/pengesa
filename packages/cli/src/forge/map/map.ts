import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Io } from '../../output.ts';
import { readManifest } from '../../project/manifest.ts';
import { buildMap } from './build.ts';
import { markdown } from './output/markdown.ts';
import { summary } from './output/summary.ts';
import type { ForgeMap } from './types.ts';

export const MAP_HELP: string = `Usage: pengesa forge map [--all] [--json | --markdown] [--no-write]

Reads the code of the app in this folder and lists its ways in (routes,
server actions, pages, jobs) with the dangerous calls each one may reach:
SQL, MongoDB, commands, files, other servers. It runs nothing, sends nothing
and needs no AI and no set-up.

"May reach" is meant: the map follows names in the code, so it can list a
branch that is never taken and miss a call chosen at run time. It finds
places to look at, not holes.

Reads Next.js, Express, Fastify, Hono and Koa. Writes
.pengesa/forge/map.json for the agent skills.

  --all        List every way in, not only the first to look at
  --json       Print the map as JSON
  --markdown   Print the map as Markdown
  --no-write   Do not write .pengesa/forge/map.json
`;

export const MAP_FILE = '.pengesa/forge/map.json';

/** Writes the map, in a folder that keeps itself out of git. */
function save(root: string, map: ForgeMap): void {
  mkdirSync(join(root, '.pengesa/forge'), { recursive: true });
  writeFileSync(join(root, '.pengesa/forge/.gitignore'), '*\n');
  writeFileSync(join(root, MAP_FILE), `${JSON.stringify(map, null, 2)}\n`);
}

const OPTIONS = {
  all: { type: 'boolean' },
  json: { type: 'boolean' },
  markdown: { type: 'boolean' },
  write: { type: 'boolean', default: true },
  help: { type: 'boolean' },
} as const;

/** `pengesa forge map`. */
export function forgeMap(argv: readonly string[], io: Io, cwd: string): number {
  const { values } = parseArgs({ args: [...argv], allowNegative: true, options: OPTIONS });
  if (values.help) {
    io.out(MAP_HELP);
    return 0;
  }
  const manifest = readManifest(cwd);
  if (!manifest) {
    io.err(`No package.json in ${cwd}. Run forge map at the root of the app.\n`);
    return 1;
  }
  const map = buildMap(cwd, manifest.name ?? basename(cwd));
  if (values.write) save(cwd, map);
  if (values.json) io.out(`${JSON.stringify(map, null, 2)}\n`);
  else if (values.markdown) io.out(markdown(map));
  else io.out(summary(map, values.all ?? false));
  if (values.write && !values.json && !values.markdown) io.out(`\n  Written to ${MAP_FILE}\n`);
  return 0;
}
