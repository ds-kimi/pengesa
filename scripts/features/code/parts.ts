import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RULE_IDS } from '../../../packages/core/src/index.ts';
import { type Part, type Read, readFile, root } from '../list.ts';
import { valuesOf } from './exports.ts';
import { optionsOf } from './options.ts';

const HELP = 'packages/cli/src/help.ts';
const FORGE = 'packages/cli/src/forge/forge.ts';
const HOOKS = 'packages/node/src/sinks/db/auto.ts';
const GUARD = 'packages/node/src/sinks/db/guard.ts';

/** The commands a help text lists, each with its sentence. */
function listed(read: Read, file: string): Array<[name: string, text: string]> {
  return [...read(file).matchAll(/^ {2}(\w+) {2,}(\S.*)$/gm)].map((m) => [
    m[1] as string,
    m[2] as string,
  ]);
}

export const commands = (read: Read = readFile): Array<[name: string, text: string]> =>
  listed(read, HELP);

// Its client is generated, so there is no file to hook: `guard()` alone takes it.
const PRISMA = { name: '@prisma/client', from: "from './prisma/client.ts'" };

/** The npm name of each driver that is hooked, from the file of its hook, and of what `guard()` adds. */
function drivers(read: Read): string[] {
  const guarded = read(GUARD).includes(PRISMA.from) ? [PRISMA.name] : [];
  const hooked = [...read(HOOKS).matchAll(/from '\.\/([^'\n]{1,80}\.ts)'/g)].map(([, file]) => {
    const name = /^const HOOK = '([^']+)'/m.exec(read(`packages/node/src/sinks/db/${file}`))?.[1];
    if (!name) throw new Error(`${file} names no driver in HOOK: scripts/features/code/parts.ts`);
    return name;
  });
  return [...hooked, ...guarded];
}

function entries(read: Read): string[] {
  const { exports } = JSON.parse(read('packages/pengesa/package.json')) as { exports: object };
  const paths = Object.keys(exports).filter((path) => !['.', './package.json'].includes(path));
  return paths.map((path) => path.replace('.', 'pengesa'));
}

/** What the code has, for the list of features to be compared with. */
export function codeParts(read: Read = readFile): Record<Part, string[]> {
  const sources = readdirSync(join(root, 'packages/pengesa/src')).filter((f) => f !== 'cli.ts');
  const values = sources.flatMap((file) => valuesOf(`packages/pengesa/src/${file}`, read));
  return {
    exports: [...new Set(values)],
    commands: [
      ...commands(read).map(([name]) => name),
      ...listed(read, FORGE).map(([name]) => `forge ${name}`),
    ],
    options: optionsOf(read),
    rules: [...RULE_IDS],
    adapters: entries(read),
    drivers: drivers(read),
  };
}
