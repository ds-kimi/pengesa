import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Feature } from '../../../scripts/features/list.ts';

/** The list that the README is written from, with what is not released yet. */
export const allFeatures: Feature[] = JSON.parse(
  readFileSync(join(process.cwd(), '..', 'docs/features.json'), 'utf8'),
);
