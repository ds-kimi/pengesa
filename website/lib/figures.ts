import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { figure } from '../../scripts/features/marks/figures.ts';

/** A figure, read from the document that measures it: the README takes it from there too. */
export function measured(name: string): string {
  return figure(name, (path) => readFileSync(join(process.cwd(), '..', path), 'utf8'));
}
