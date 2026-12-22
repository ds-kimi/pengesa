import { plural } from '../../map/output/words.ts';
import type { ForgeMap } from '../../map/types.ts';

/** The blind spots without the names of files and packages, which say what the app is made of. */
export function unseen({ blind, read, ways }: ForgeMap, detailed: boolean): string[] {
  if (detailed) return blind;
  const handed = ways.filter(({ answeredBy }) => answeredBy);
  const names = [...read.tooLarge, ...handed.map(({ answeredBy }) => `answered by ${answeredBy},`)];
  return [
    ...(handed.length ? [`${plural(handed.length, 'way')} in answered by a package.`] : []),
    ...(read.tooLarge.length ? [`${plural(read.tooLarge.length, 'file')} too large to read.`] : []),
    ...blind.filter((line) => !names.some((name) => line.includes(name))),
  ];
}
