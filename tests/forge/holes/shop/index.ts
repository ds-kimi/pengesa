import type { TestApp } from '../../support/types.ts';
import { ACCOUNTS } from './accounts.ts';
import { NORMAL } from './normal.ts';
import { ORDERS } from './orders.ts';
import { READING } from './reading.ts';

export const shop: TestApp = {
  name: 'shop',
  holes: [...ORDERS, ...ACCOUNTS, ...READING].sort((a, b) => a.id.localeCompare(b.id)),
  normal: NORMAL,
};
