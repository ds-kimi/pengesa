import type { Detector, DetectorKind } from './types.ts';

/**
 * Declares a detector: a check your application owns, run on the request
 * or on a dangerous call, next to the built-in rules.
 *
 * ```ts
 * export default defineDetector({
 *   id: 'app.invoice-owner',
 *   on: 'sql',
 *   routes: ['GET /api/invoices/:id'],
 *   why: 'An invoice is read without checking who owns it',
 *   check({ call, user }) {
 *     if (!call.tables.includes('invoices')) return;
 *     if (!call.shape?.includes('owner_id = ?')) return { reason: 'no filter on the owner' };
 *   },
 * });
 * ```
 *
 * Pass it to `install` or an adapter as `detectors: [...]`. It reports
 * until `rules: { 'app.invoice-owner': 'block' }` turns it on. One that
 * throws lets the call through and is reported. Returns its argument:
 * problems are found at startup, all at once.
 */
export function defineDetector<K extends DetectorKind, J extends boolean = false>(
  detector: Detector<K, J>,
): Detector<K> {
  return detector;
}
