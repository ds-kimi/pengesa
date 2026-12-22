import type { PackageManager } from './manager.ts';

/** The commands to print, in the words of the project's package manager. */
export function commandsOf(manager: PackageManager): {
  add: string;
  exec: string;
  run: (script: string) => string;
} {
  if (manager === 'npm')
    return { add: 'npm install pengesa', exec: 'npx pengesa', run: (s) => `npm run ${s}` };
  if (manager === 'bun')
    return { add: 'bun add pengesa', exec: 'bunx pengesa', run: (s) => `bun run ${s}` };
  return {
    add: `${manager} add pengesa`,
    exec: `${manager} exec pengesa`,
    run: (s) => `${manager} ${s}`,
  };
}
