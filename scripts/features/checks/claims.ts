import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { inWords, majorsOf, nodeVersions } from '../code/versions.ts';
import { type Problem, type Read, root } from '../list.ts';
import { PAGES } from '../marks/pages.ts';
import { byHand } from '../marks/syntax.ts';

/** Written by hand, and saying which versions are supported or how many of something there are. */
const HAND = [
  ...Object.keys(PAGES),
  ...['docs/guides/README.md', 'website/content/docs-nav.json', 'website/SEO.md'],
  ...['website/lib/seo/own.ts', 'website/content/home.ts', 'website/components/home/hero.tsx'],
];
const VERSIONS =
  /\b(Next\.js|Express|Fastify|Hono|Koa|Node)(?: app)? \(?(\d+(?:, \d+)*(?:,? (?:and|or) \d+)?)\b(?![.\d])/g;
const WORDS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const COUNTS = new RegExp(
  `\\b(${WORDS.join('|')}|\\d+) (skills|recipes|complete (?:detectors|ones))\\b`,
  'gi',
);
/** What only a measurement gives. */
const FIGURE =
  /(?<![\d.,])\d[\d.,]{0,12}(?: to \d[\d.]{0,6})? (?:ms|kB|attempts|cases|(?:normal )?requests)\b|(?<!\d)\d{1,6} of \d{1,6}\b/g;

function versionProblems(page: string, text: string, read: Read): Problem[] {
  return [...text.matchAll(VERSIONS)].flatMap(([whole, name = '', said = '']) => {
    const known =
      name === 'Node'
        ? nodeVersions(read)
        : majorsOf(name === 'Next.js' ? 'next' : name.toLowerCase(), read);
    const told = (said.match(/\d+/g) ?? []).map(Number);
    // One version alone names an example, or the oldest: it has only to be supported.
    const right =
      told.every((one) => known.includes(one)) &&
      (told.length === 1 || told.length === known.length);
    return right
      ? []
      : [
          `${page}: "${whole}", but the packages and CI say ${name} ${inWords(known)}. Correct ${page}.`,
        ];
  });
}

function countProblems(page: string, text: string, read: Read): Problem[] {
  const skills = readdirSync(join(root, 'skills')).length;
  const recipes = (read('docs/guides/recipes.md').match(/^## /gm) ?? []).length;
  return [...text.matchAll(COUNTS)].flatMap(([whole, said = '', what]) => {
    const told = WORDS.includes(said.toLowerCase())
      ? WORDS.indexOf(said.toLowerCase())
      : Number(said);
    const count = what === 'skills' ? skills : recipes;
    return told === count ? [] : [`${page}: "${whole}", but there are ${count}. Correct ${page}.`];
  });
}

/** What is written by hand and can fall behind the code. */
export function claimProblems(read: Read): Problem[] {
  return HAND.flatMap((page) => {
    const text = byHand(read(page));
    const prose = text.replace(/^```[\s\S]*?^```$/gm, '');
    const typed = page in PAGES ? [...prose.matchAll(FIGURE)] : [];
    return [
      ...versionProblems(page, text, read),
      ...countProblems(page, text, read),
      ...typed.map(
        ([figure]) =>
          `${page}: "${figure}" is typed by hand. Name its source in scripts/features/marks/figures.ts, and put it between marks.`,
      ),
    ];
  });
}
