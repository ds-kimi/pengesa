import type { Read } from '../list.ts';

const major = (range: string) => Number(/\d+/.exec(range)?.[0]);

/** From the oldest that the package accepts to the one the tests run on. */
export function majorsOf(name: string, read: Read): number[] {
  const { peerDependencies } = JSON.parse(read('packages/pengesa/package.json'));
  const { devDependencies } = JSON.parse(read(`packages/${name}/package.json`));
  const first = major(peerDependencies[name]);
  const count = major(devDependencies[name]) - first + 1;
  return Array.from({ length: count }, (_, i) => first + i);
}

/** The versions of Node that CI runs the tests on. */
export function nodeVersions(read: Read): number[] {
  const list = /^ +node: \[([\d, ]+)\]/m.exec(read('.github/workflows/ci.yml'))?.[1] ?? '';
  return list.split(',').map(Number);
}

/** `22, 24 and 26` */
export function inWords(list: ReadonlyArray<number | string>): string {
  return list.length < 2 ? `${list[0]}` : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}
