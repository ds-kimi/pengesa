import { type AnyMethod, standIn } from '../../patched.ts';
import { keepCallback, keepEvents, wrapCallbacks } from '../callbacks.ts';
import { type Proto, patchMethod } from '../classes.ts';

const MAX_DEPTH = 4;

/** True when `values` holds a `mysql.raw(...)`: text the driver writes into the query as it is. */
export function holdsRaw(values: unknown, depth = 0): boolean {
  if (!values || typeof values !== 'object' || depth > MAX_DEPTH) return false;
  if (typeof (values as { toSqlString?: unknown }).toSqlString === 'function') return true;
  // A buffer would be walked byte by byte.
  if (ArrayBuffer.isView(values)) return false;
  const list: unknown[] = Array.isArray(values) ? values : Object.values(values);
  return list.some((value) => holdsRaw(value, depth + 1));
}

/** True for a connection whose `queryFormat` option fills the values in with the application's own code. */
function formatsItself(target: unknown): boolean {
  const { config } = target as { config?: { queryFormat?: unknown } };
  return typeof config?.queryFormat === 'function';
}

/**
 * The text of `sql` once the driver filled in its values, when one of them
 * is raw SQL or the application fills them in; else undefined, since a value
 * the driver escaped cannot change the query.
 */
export function filledText(
  target: unknown,
  sql: string,
  values: unknown,
  named?: unknown,
): string | undefined {
  const { format } = target as { format?: AnyMethod };
  if (typeof format !== 'function') return undefined;
  if (!holdsRaw(values) && !formatsItself(target)) return undefined;
  try {
    // A copy: the driver formats again, and a formatter may empty the list it is given.
    const text = format.call(target, sql, Array.isArray(values) ? [...values] : values, named);
    return typeof text === 'string' ? text : undefined;
  } catch {
    // It fails the same way in the driver, which reports it as the caller expects.
    return undefined;
  }
}

/** The callback of `prepare` receives a statement, whose `execute` calls back too. */
function onPrepared(callback: AnyMethod): AnyMethod {
  return standIn((error: unknown, statement: unknown, ...rest: unknown[]) => {
    if (statement) {
      patchMethod(Object.getPrototypeOf(statement) as Proto, 'execute', wrapCallbacks);
    }
    return callback(error, statement, ...rest);
  }, callback);
}

/**
 * Calls the driver with every way it calls back tied to the request: the
 * callback, that of a query a pool built earlier, and the events of the query.
 */
export function sendKept(
  original: AnyMethod,
  method: string,
  target: unknown,
  args: unknown[],
): unknown {
  const kept = args.map(keepCallback);
  const built = args[0] as { onResult?: unknown } | string;
  if (typeof built === 'object' && typeof built.onResult === 'function') {
    built.onResult = keepCallback(built.onResult);
  }
  const last = kept.length - 1;
  if (method === 'prepare' && typeof kept[last] === 'function') {
    kept[last] = onPrepared(kept[last] as AnyMethod);
  }
  return keepEvents(original.apply(target, kept));
}
