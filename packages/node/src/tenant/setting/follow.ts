import { hear, outcomeOf, type Settle } from './outcome.ts';

/** A query object the application built: the driver calls its handlers. */
interface QueryObject {
  submit?: unknown;
  callback?: unknown;
  handleError?: unknown;
  handleReadyForQuery?: unknown;
  once?: (event: string, listener: () => void) => unknown;
}

function followObject(query: QueryObject, settle: Settle): void {
  const { handleError, handleReadyForQuery } = query;
  if (typeof handleError === 'function') query.handleError = hear(handleError, settle);
  if (typeof handleReadyForQuery === 'function') {
    query.handleReadyForQuery = function ready(this: unknown, ...args: unknown[]) {
      settle('done');
      return handleReadyForQuery.apply(this, args);
    };
  } else if (typeof query.once === 'function') query.once('end', () => settle('done'));
  else settle('lost');
}

/** The promise the application gets is the one made here, so an error nobody handles is still told. */
function followResult(result: unknown, settle: Settle): unknown {
  if (typeof (result as Promise<unknown> | undefined)?.then !== 'function') {
    settle('lost');
    return result;
  }
  return (result as Promise<unknown>).then(
    (value) => {
      settle('done');
      return value;
    },
    (error) => {
      settle(outcomeOf(error));
      throw error;
    },
  );
}

/**
 * Runs `send` with arguments that tell `settle` how the query ended: through
 * the object, the callback or the promise the application gets its answer by.
 */
export function follow(
  send: (args: unknown[]) => unknown,
  args: unknown[],
  settle: Settle,
): unknown {
  const query = args[0] as QueryObject | null | undefined;
  if (typeof query?.submit === 'function') {
    followObject(query, settle);
    return send(args);
  }
  const heard = args.map((arg) => (typeof arg === 'function' ? hear(arg, settle) : arg));
  const own = typeof query?.callback === 'function';
  if (own)
    heard[0] = Object.create(query as object, {
      callback: { value: hear(query?.callback, settle), writable: true },
    });
  const result = send(heard);
  const calls = own || args.some((arg) => typeof arg === 'function');
  return calls ? result : followResult(result, settle);
}
