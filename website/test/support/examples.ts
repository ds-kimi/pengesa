import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PengesaConfig } from '../../../packages/core/src/config/types.ts';
import { ruleOfHeading } from '../../lib/reference/places.ts';

export interface Example {
  file: string;
  /** The rule of the heading above it. */
  rule: string;
  answer: 'reported' | 'allowed';
  /** A case of the corpus, or the id of the rule when the text itself is the request. */
  id: string;
  text: string;
  /** The nearest configuration above it. */
  config: PengesaConfig;
}

const PIECES =
  /^#+ `.*$|^(?<indent> *)```\w+ (?<kind>config|reported|allowed) ?(?<id>\S*)\n(?<text>[\s\S]*?)^\k<indent>```$/gm;

export const examples: Example[] = [];
export const configExamples: Pick<Example, 'file' | 'text' | 'config'>[] = [];

function readExamples(file: string): void {
  let rule = '';
  let config: PengesaConfig = {};
  for (const { 0: all, groups } of readFileSync(join('..', file), 'utf8').matchAll(PIECES)) {
    const { kind, id = '', text = '' } = groups ?? {};
    if (kind === 'config') {
      config = new Function(`return ({${text}})`)() as PengesaConfig;
      configExamples.push({ file, text, config });
    } else if (kind === 'reported' || kind === 'allowed') {
      examples.push({ file, rule, answer: kind, id, text: text.trimEnd(), config });
    } else rule = ruleOfHeading(all) ?? '';
  }
}

for (const folder of ['docs/rules', 'docs/cve']) {
  for (const name of readdirSync(join('..', folder))) readExamples(`${folder}/${name}`);
}
