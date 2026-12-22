import type { TestApp } from '../../support/types.ts';
import { NORMAL } from './normal.ts';
import { PATIENTS } from './patients.ts';
import { RECORDS } from './records.ts';
import { SERVICES } from './services.ts';

export const clinic: TestApp = {
  name: 'clinic',
  holes: [...RECORDS, ...PATIENTS, ...SERVICES].sort((a, b) => a.id.localeCompare(b.id)),
  normal: NORMAL,
};
