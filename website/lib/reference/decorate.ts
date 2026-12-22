import { posix } from 'node:path';
import { allFeatures } from '../features/read.ts';
import { slug } from '../markdown/headings.ts';
import { RULES_FOLDER, ruleOfHeading, rulePlaces } from './places.ts';
import { ruleFacts } from './rules.ts';
import { sinceVersion } from './since.ts';

const LEVELS = {
  stable: "**Stable.** It refuses when `mode` is `'block'`, and reports in monitor mode.",
  preview: "**Preview.** It reports, and refuses only when you set it to `'block'` by name.",
};

function factsOf(id: string): string {
  const rule = ruleFacts.get(id);
  if (!rule) throw new Error(`${RULES_FOLDER} explains ${id}, which is not a rule`);
  const since = sinceVersion(id);
  return [
    LEVELS[rule.level],
    rule.looksAt ? `It looks at ${rule.looksAt}.` : '',
    since ? `In pengesa since ${since}.` : 'Not released yet.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** What the code knows of a rule is written under its title, and never typed by hand. */
function addFacts(source: string): string {
  return source
    .split('\n')
    .flatMap((line) => {
      const id = ruleOfHeading(line);
      return id ? [line, '', factsOf(id)] : [line];
    })
    .join('\n');
}

/** In the list of all rules, each id leads to the place that explains it. */
function linkIds(source: string, file: string): string {
  return source.replace(/^\| `([\w.-]+)` \|/gm, (row, id: string) => {
    const place = rulePlaces.find((one) => one.id === id);
    if (!place) return row;
    const path = posix.relative(posix.dirname(file), place.file);
    return `| [\`${id}\`](${path}${place.heading ? `#${slug(place.heading)}` : ''}) |`;
  });
}

/** A guide that is only about features of the next version says so under its title. */
function addRelease(source: string, file: string): string {
  const about = allFeatures.filter(({ guide }) => guide.split('#')[0] === file);
  if (!about.length || about.some(({ since }) => since !== 'next')) return source;
  return source.replace(/^# .*$/m, '$&\n\n*Not released yet: this comes with the next version.*');
}

/** Adds to a document of the reference what is only in the code. */
export function decorate(source: string, file: string): string {
  if (file.startsWith(`${RULES_FOLDER}/`)) return addFacts(source);
  if (file === 'docs/reference/rules.md') return linkIds(source, file);
  return addRelease(source, file);
}
