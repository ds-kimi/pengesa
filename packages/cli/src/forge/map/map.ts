import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Io } from '../../output.ts';
import { writeInside } from '../../project/inside.ts';
import { readManifest } from '../../project/manifest.ts';
import { recordNone, showChanged, takeAsBase } from '../lock/command.ts';
import { LOCK_FILE } from '../lock/lock.ts';
import { SETTINGS_FILE } from '../settings.ts';
import { buildSigned } from './build.ts';
import { markdown } from './output/markdown.ts';
import { summary } from './output/summary.ts';
import { unitsText, unitText } from './output/units.ts';
import type { ForgeMap } from './types.ts';

export const MAP_HELP: string = `Usage: pengesa forge map [--all] [--json | --markdown] [--no-write]
       pengesa forge map --units | --unit <id>
       pengesa forge map --lock
       pengesa forge map --changed [--json]
       pengesa forge map --none <way in> --reason <text>

Reads the code of the app in this folder and lists its ways in (routes,
server actions, pages, jobs, tools of a model) with the dangerous calls each one may reach:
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
  --units      List the units of work: ways in cut into pieces an agent can
               read in one go
  --unit       One of them, with its files, its ways in and their calls

It knows a check of the caller by its name: requireUser(), canEdit(). List those
with other names in ${SETTINGS_FILE}: { "checks": ["demand"] }.

To be asked about what changes, commit ${LOCK_FILE}:

  --lock       Take the code as it is now as the base, whatever is unanswered
  --changed    List the ways in that are new or changed since, and which
               detectors watch them
  --none       Record that a way in needs no detector, as it is now. When it
               changes, the question comes back
  --reason     Why, in one sentence

--changed, and --lock when there is a base already, load the detectors of
the app. Nothing else here does.
`;

export const MAP_FILE = '.pengesa/forge/map.json';

/** The map of the app at `root`. Throws when there is none. */
export function mapApp(root: string): ReturnType<typeof buildSigned> {
  const manifest = readManifest(root);
  if (!manifest && existsSync(join(root, 'package.json')))
    throw new Error(`package.json in ${root} is not valid JSON.`);
  if (!manifest) throw new Error(`no package.json in ${root}. Run this at the root of the app.`);
  return buildSigned(root, manifest.name ?? basename(root));
}

export const FORGE_FOLDER = '.pengesa/forge';

/** Makes the folder for what forge writes, which keeps itself out of git. */
export function makeFolder(root: string): void {
  writeInside(root, `${FORGE_FOLDER}/.gitignore`, '*\n');
}

function save(root: string, map: ForgeMap): void {
  makeFolder(root);
  writeInside(root, MAP_FILE, `${JSON.stringify(map, null, 2)}\n`);
}

const OPTIONS = {
  all: { type: 'boolean' },
  json: { type: 'boolean' },
  markdown: { type: 'boolean' },
  'no-write': { type: 'boolean' },
  units: { type: 'boolean' },
  unit: { type: 'string' },
  lock: { type: 'boolean' },
  changed: { type: 'boolean' },
  none: { type: 'string' },
  reason: { type: 'string' },
  help: { type: 'boolean' },
} as const;

/** `pengesa forge map`. */
export async function forgeMap(argv: readonly string[], io: Io, cwd: string): Promise<number> {
  const { values } = parseArgs({ args: [...argv], options: OPTIONS });
  if (values.help) {
    io.out(MAP_HELP);
    return 0;
  }
  const { map, signed } = mapApp(cwd);
  const write = !values['no-write'];
  if (write) save(cwd, map);
  if (values.none !== undefined) return recordNone(cwd, signed, values.none, values.reason, io);
  if (values.lock) return takeAsBase(cwd, signed, io);
  if (values.changed) return showChanged(cwd, signed, values.json ?? false, io);
  if (values.unit !== undefined || values.units) {
    io.out(values.unit === undefined ? unitsText(map) : unitText(map, values.unit));
    return 0;
  }
  if (values.json) io.out(`${JSON.stringify(map, null, 2)}\n`);
  else if (values.markdown) io.out(markdown(map));
  else io.out(summary(map, values.all ?? false));
  if (write && !values.json && !values.markdown) io.out(`\n  Written to ${MAP_FILE}\n`);
  return 0;
}
