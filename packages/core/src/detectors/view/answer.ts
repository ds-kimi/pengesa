import { isUnawaited } from '../../unawaited.ts';
import type { DetectorMatch } from '../types.ts';

/**
 * The value as text, or undefined when it has none. It often comes from the
 * request: `{"toString":1}`, a form object without a prototype and a list a
 * few thousand levels deep all throw, and the find would be lost with them.
 */
function textOf(value: unknown): string | undefined {
  try {
    return value === undefined ? undefined : String(value);
  } catch {
    return undefined;
  }
}

/** Reads what a check returned; throws when it is not an answer. */
export function answerOf(
  raw: unknown,
): { reason: string; value: string | undefined; unsure: boolean } | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (isUnawaited(raw)) throw new Error('check returned a promise; it must be synchronous');
  const { reason, value, unsure } = raw as Partial<DetectorMatch>;
  if (typeof reason !== 'string' || !reason)
    throw new Error('check must return nothing or { reason }');
  return { reason, value: textOf(value), unsure: unsure === true };
}
