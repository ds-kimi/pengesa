import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { anchors } from '../../../tests/support/docs.ts';
import { codeParts } from '../code/parts.ts';
import {
  type Feature,
  features,
  LIST,
  PARTS,
  type Problem,
  partsOf,
  type Read,
  root,
} from '../list.ts';

const NAV = 'website/content/docs-nav.json';

/** What the code has and no feature names, and the other way round. */
function partProblems(list: Feature[], read: Read): Problem[] {
  const code = codeParts(read);
  return PARTS.flatMap((part) => {
    const named = list.flatMap((one) => (one[part] ?? []).map((name) => [name, one.id] as const));
    const all = new Set(named.map(([name]) => name));
    const orphans = code[part]
      .filter((name) => !all.has(name))
      .map(
        (name) =>
          `${name} is in the code and in no feature. Add it to "${part}" of its feature in ${LIST}, or add a feature, then run pnpm docs:sync.`,
      );
    const gone = named
      .filter(([name]) => !code[part].includes(name))
      .map(
        ([name, id]) =>
          `${LIST}: the feature "${id}" names ${name} in "${part}", which is not in the code. Remove it, then run pnpm docs:sync.`,
      );
    return [...orphans, ...gone];
  });
}

function guideProblems({ id, guide = '' }: Feature, read: Read, published: Set<string>): Problem[] {
  const [file = '', heading] = guide.split('#');
  if (!file.startsWith('docs/') || !existsSync(join(root, file))) {
    return [
      `${LIST}: the feature "${id}" has no guide. Write one in docs/guides/ and put its path in "guide".`,
    ];
  }
  if (heading && !anchors(read(file)).has(heading)) {
    return [
      `${LIST}: the guide of "${id}" has no heading #${heading}. Correct "guide", or the heading in ${file}.`,
    ];
  }
  return published.has(file)
    ? []
    : [`${file}, the guide of "${id}", is not on the website. Add it to ${NAV}.`];
}

const newer = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) > 0;

/** The version of a feature: `next`, or one that exists. */
function sinceProblems(one: Feature, version: string, released: boolean): Problem[] {
  const { id, since, next = [] } = one;
  const strange = next.filter((name) => !partsOf(one).includes(name));
  if (strange.length)
    return [
      `${LIST}: "next" of "${id}" names ${strange.join(', ')}, which is in none of its parts.`,
    ];
  if (since === 'next' || next.length) {
    return released
      ? [
          `${LIST}: "${id}" is still marked next, or a part of it. Run pnpm docs:release, and commit what it writes.`,
        ]
      : [];
  }
  if (/^\d+\.\d+\.\d+$/.test(since) && !newer(since, version)) return [];
  return [`${LIST}: "since" of "${id}" is ${since}. Write "next": releasing gives it its version.`];
}

/** `released`: the check of a release, where nothing may be left as `next`. */
export function listProblems(read: Read, released = false): Problem[] {
  const list = features(read);
  const nav = JSON.parse(read(NAV)) as Array<{ pages: Array<{ file: string }> }>;
  const published = new Set(nav.flatMap(({ pages }) => pages.map(({ file }) => file)));
  const { version } = JSON.parse(read('packages/pengesa/package.json'));
  return [
    ...partProblems(list, read),
    ...list.flatMap((one) => guideProblems(one, read, published)),
    ...list.flatMap((one) => sinceProblems(one, version, released)),
  ];
}
