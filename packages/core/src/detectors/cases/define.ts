import type { Detector, DetectorKind } from '../types.ts';
import type { CaseLists, DetectorCases } from './types.ts';

/**
 * Declares the cases that prove a detector, in `<name>.cases.ts` next to it:
 *
 * ```ts
 * export default defineCases(invoiceOwner, {
 *   attacks: [
 *     {
 *       name: 'ann opens the invoice of bob',
 *       request: { url: '/api/invoices/2' },
 *       user: 'ann',
 *       call: { text: 'SELECT * FROM invoices WHERE id = $1', values: [2] },
 *     },
 *   ],
 *   normal: [],
 * });
 * ```
 *
 * `pengesa forge check` runs them, with every built-in rule in block mode
 * next to the detector. Nothing is sent and no query is made. Returns its
 * arguments: `forge check` says what is wrong with them.
 */
export function defineCases<K extends DetectorKind>(
  detector: Detector<K>,
  cases: CaseLists<K>,
): DetectorCases<K> {
  return { detector, ...cases };
}
