import { report, triage } from './period.ts';
import { explain, suggest } from './single.ts';
import type { Build } from './types.ts';

export type { Build, Task } from './types.ts';

export const TASKS: Readonly<Record<string, Build>> = { explain, triage, suggest, report };
