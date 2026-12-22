import { keepCallback, keepEvents } from '../callbacks.ts';

/** A query object the application built: `pg.Query`, `pg-cursor`, `pg-query-stream`, `pg-copy-streams`. */
interface Submittable {
  submit?: unknown;
  text?: unknown;
  callback?: unknown;
  /** The cursor inside a `pg-query-stream`, the only place that holds its text. */
  cursor?: { text?: unknown };
  read?: (rows: number, callback?: unknown) => unknown;
  pipe?: unknown;
}

/** The SQL text of the first argument of `query()`: a string, `{ text }` or a query object. */
export function queryText(first: unknown): string | undefined {
  if (typeof first === 'string') return first;
  const query = first as Submittable | null | undefined;
  const text = query?.text ?? query?.cursor?.text;
  return typeof text === 'string' ? text : undefined;
}

/** A cursor hands each batch of rows to the callback of `read`. */
function keepReads(query: Submittable): void {
  const { read } = query;
  if (typeof read !== 'function' || typeof query.pipe === 'function') return;
  query.read = (rows, callback) => read.call(query, rows, keepCallback(callback));
}

/**
 * The arguments of `query()` with every way they call back tied to the
 * request: a callback argument, `{ text, callback }`, and the events of a
 * query object. The caller's own options object is never written to, since
 * it may be used again in another request.
 */
export function keepQuery(args: unknown[]): unknown[] {
  const [first, ...rest] = args;
  const kept = rest.map(keepCallback);
  if (!first || typeof first !== 'object') return [first, ...kept];
  const query = first as Submittable;
  const callback = keepCallback(query.callback);
  if (typeof query.submit !== 'function') {
    if (typeof callback !== 'function') return [first, ...kept];
    return [Object.create(first, { callback: { value: callback, writable: true } }), ...kept];
  }
  if (typeof callback === 'function') query.callback = callback;
  keepReads(query);
  return [keepEvents(first), ...kept];
}
