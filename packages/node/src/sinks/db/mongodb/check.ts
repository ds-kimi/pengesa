import { detectNoSqlInjection, SINK_RULES } from '@pengesa/core';
import { valuesOf } from '../../../context/candidates.ts';
import { currentContext } from '../../../context/context.ts';
import { refuseCall } from '../../../detectors/call.ts';
import { markSeen } from '../../../runtime/hooks.ts';
import { checkSink, type SinkVerdict } from '../../check.ts';
import { hooksOf } from '../classes.ts';

function verdictFor(filters: unknown[], values: Parameters<typeof detectNoSqlInjection>[1]) {
  for (const filter of filters) {
    const found = detectNoSqlInjection(filter, values);
    if (found) return found;
  }
  return undefined;
}

/**
 * Checks the filters, pipeline or update of one call on `collection`.
 * Returns the error to raise instead of making the call, else undefined.
 * The request's values, and those handed to `untrusted()`, are compared by
 * name, because the name of a field is what carries an operator
 * (`password[$ne]`).
 */
export function checkFilters(
  collection: unknown,
  method: string,
  filters: unknown[],
): Error | undefined {
  const [hook = 'mongodb', ...others] = hooksOf(collection);
  for (const other of others) markSeen(other);
  return checkSink({
    hook,
    what: `a ${method} ran (${hook})`,
    detect(context): SinkVerdict | undefined {
      const found = verdictFor(filters, valuesOf(context));
      if (!found) return undefined;
      const { source, key, value } = found.value;
      const candidate = { text: value, source, key, original: value };
      const reason = `NoSQL injection in ${method}: ${found.reason}`;
      return { rule: SINK_RULES.nosqli, match: { reason, candidate } };
    },
  });
}

/** Runs the application's `mongo` detectors on one call on `target`. */
export function detectMongo(
  target: unknown,
  method: string,
  filter: unknown,
  update: unknown,
): Error | undefined {
  return refuseCall(currentContext(), 'mongo', hooksOf(target)[0] ?? 'mongodb', () => {
    const { collectionName } = target as { collectionName?: unknown };
    return { collection: String(collectionName ?? ''), method, filter, update };
  });
}
