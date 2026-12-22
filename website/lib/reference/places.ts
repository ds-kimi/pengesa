import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RULES_FOLDER = 'docs/rules';
const HEADING = /^(#+) `([a-z0-9.-]+)`: .*$/;

export interface RulePlace {
  id: string;
  /** From the root of the repository. */
  file: string;
  /** Nothing when the whole page is about this rule. */
  heading?: string;
}

/** The rule that a heading is about: its id comes first, as code. */
export function ruleOfHeading(line: string): string | undefined {
  return line.match(HEADING)?.[2];
}

function placesIn(name: string): RulePlace[] {
  const file = `${RULES_FOLDER}/${name}`;
  const lines = readFileSync(join('..', file), 'utf8').split('\n');
  return lines.flatMap((line) => {
    const [, marks, id] = line.match(HEADING) ?? [];
    if (!id) return [];
    return [marks === '#' ? { id, file } : { id, file, heading: line.replace(/^#+ /, '') }];
  });
}

/** Where each rule is explained: a page, or a part of one. */
export const rulePlaces: RulePlace[] = readdirSync(join('..', RULES_FOLDER))
  .filter((name) => name.endsWith('.md'))
  .flatMap(placesIn);
