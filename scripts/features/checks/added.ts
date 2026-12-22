import { type Feature, features, LIST, PARTS, type Problem, type Read } from '../list.ts';
import { git } from './changesets.ts';

/** The list as it is on `base`. Nothing on a copy without it. */
export function listOn(base: string): Feature[] | undefined {
  try {
    return JSON.parse(git('show', `${git('merge-base', base, 'HEAD').trim()}:${LIST}`));
  } catch {
    return undefined;
  }
}

/** A part added to a released feature is not out yet, and has to say so. */
export function addedProblems(before: readonly Feature[], read: Read): Problem[] {
  return PARTS.flatMap((part) => {
    // By kind: a command and an option can have the same name.
    const known = new Set(before.flatMap((one) => one[part] ?? []));
    return features(read)
      .filter(({ since }) => since !== 'next')
      .flatMap(({ id, next = [], [part]: names = [] }) =>
        names
          .filter((name) => !known.has(name) && !next.includes(name))
          .map(
            (name) =>
              `${LIST}: ${name} is new in "${id}", which is released. Add "next": ["${name}"] to it, then run pnpm docs:sync: releasing removes it.`,
          ),
      );
  });
}
