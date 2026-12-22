import type { Way } from '../../../lib/check/types.ts';

export interface Change {
  /** What the application does before it writes the value in the query. */
  does: string;
  sends: string;
  way: Way;
  write: (value: string) => string;
  /** The value is not in this request at all. */
  before?: boolean;
}

const afterBar = (value: string) => value.slice(value.indexOf('|') + 1);
const asItIs = (value: string) => value;
const fromHex = (value: string) =>
  value.replace(/[0-9a-f]{2}/gi, (pair) => String.fromCharCode(Number.parseInt(pair, 16)));

/** The limits of docs/limits.md that a search box can show, and first the case that is caught. */
export const changes = {
  nothing: { does: 'Nothing', sends: '0 OR 1=1', way: 'number', write: asItIs },
  cut: {
    does: 'Keeps the first 8 characters',
    sends: '0 OR 1=1 and padding',
    way: 'number',
    write: (value) => value.slice(0, 8),
  },
  split: {
    does: 'Uses what follows the |',
    sends: 'shoes|0 OR 1=1',
    way: 'number',
    write: afterBar,
  },
  hex: { does: 'Decodes hex', sends: '30204f5220313d31', way: 'number', write: fromHex },
  remove: {
    does: 'Removes every --',
    sends: '0 O--R 1=1',
    way: 'number',
    write: (value) => value.replaceAll('--', ''),
  },
  store: {
    does: 'Stores it, and uses it the next day',
    sends: '0 OR 1=1',
    way: 'number',
    write: asItIs,
    before: true,
  },
} satisfies Record<string, Change>;

export type ChangeName = keyof typeof changes;
