import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CorpusCase } from '../../packages/core/src/index.ts';

export const corpusDir: string = join(import.meta.dirname, '..', '..', 'corpus');

type Stored = Omit<CorpusCase, 'detector' | 'label'>;
const FOLDERS = { attacks: 'attack', bypass: 'attack', benign: 'benign' } as const;

/**
 * Reads `corpus/attacks/*.json`, `corpus/bypass/*.json` and
 * `corpus/benign/*.json`. The folder gives a case its label and the file
 * name its detector, so neither is repeated in every case. A bypass attempt
 * is an attack like any other; its id (`-x-`) says where it came from.
 */
export function loadCorpus(dir: string = corpusDir): CorpusCase[] {
  const cases: CorpusCase[] = [];
  for (const [folder, label] of Object.entries(FOLDERS)) {
    for (const file of readdirSync(join(dir, folder)).filter((f) => f.endsWith('.json'))) {
      const stored = JSON.parse(readFileSync(join(dir, folder, file), 'utf8')) as Stored[];
      const detector = file.slice(0, -'.json'.length);
      for (const entry of stored) cases.push({ ...entry, detector, label });
    }
  }
  return cases;
}
