import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The folder of skills that came with this command: next to `dist/` in the
 * published package, at the root of the repository when run from source.
 */
export function shippedFolder(from: string = dirname(fileURLToPath(import.meta.url))): string {
  const folder = join(from, 'skills');
  if (existsSync(join(folder, 'pengesa-setup', 'SKILL.md'))) return folder;
  const above = dirname(from);
  if (above === from) throw new Error('the skills are missing from this copy of pengesa');
  return shippedFolder(above);
}

/** Every file of the skills with its content, keyed by its `/` path: `pengesa-setup/SKILL.md`. */
export function shippedFiles(folder: string = shippedFolder()): Map<string, string> {
  // Names, not entries: in the archives of Yarn Plug'n'Play the `parentPath` of an entry leaves out `folder`.
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.md'))
    .sort();
  return new Map(
    files.map((file) => [file.split(sep).join('/'), readFileSync(join(folder, file), 'utf8')]),
  );
}

/** The names of the skills, in the order somebody meets them. */
export const SKILLS: ReadonlyArray<readonly [name: string, when: string]> = [
  ['pengesa-setup', 'install pengesa, or start a new app with its rules written down'],
  ['pengesa-forge', 'an app that exists: read all of it, write detectors and prove them'],
  ['pengesa-code', 'every day: decide whether the change at hand needs a detector'],
  ['pengesa-review', 'a pull request: what it adds that nobody watches'],
  ['pengesa-respond', 'an event in the log: explain it, fix it, catch it next time'],
];
