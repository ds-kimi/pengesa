import { callValues } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { keepCallback, keepEvents } from '../callbacks.ts';
import { checkSqlOn } from '../classes.ts';
import { filledText } from '../mysql2/filled.ts';

/** The driver's `Query`: an emitter whose `end(error)` reports to the caller. */
interface Query {
  sql?: unknown;
  values?: unknown;
  _callback?: unknown;
  end(error?: Error): void;
  on(event: 'error', listener: () => void): unknown;
}

type CreateQuery = (sql: unknown, values?: unknown, callback?: unknown) => Query;

/**
 * Wraps `Connection#query` of the classic `mysql` driver. The arguments are
 * turned into the driver's own `Query` first, the same call the original
 * makes, so every form (text, options object, query object handed on by a
 * pool) is read one way. A block ends that query with the error: the
 * driver then calls the callback or emits `error`, and emits `end`, which a
 * pool waits for to release the connection.
 */
export function wrapQuery(original: AnyMethod, createQuery: CreateQuery): AnyMethod {
  return standIn(function query(this: unknown, ...args: unknown[]) {
    const built = createQuery(args[0], args[1], args[2]);
    // Also when a pool built the query earlier.
    built._callback = keepCallback(built._callback);
    keepEvents(built);
    if (typeof built.sql !== 'string') return original.call(this, built);
    const values = callValues([built.sql, built.values]);
    const sent = filledText(this, built.sql, built.values);
    const blocked = checkSqlOn(this, built.sql, { dialect: 'mysql', sent }, values);
    if (!blocked) return original.call(this, built);
    // The driver's queue listens for `error` on every query it runs; this
    // one never reaches it, and with a callback the error is reported there.
    if (built._callback) built.on('error', () => {});
    process.nextTick(() => built.end(blocked));
    return built;
  }, original);
}
