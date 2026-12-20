import { EventEmitter } from 'node:events';
import { callValues } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSqlOn } from '../classes.ts';

/** The SQL of the first argument: a string, `{ sql }` or a query command. */
function textOf(first: unknown): string | undefined {
  if (typeof first === 'string') return first;
  const sql = (first as { sql?: unknown } | null | undefined)?.sql;
  return typeof sql === 'string' ? sql : undefined;
}

interface SqlModeSource {
  _sqlMode?: () => { noBackslashEscapes?: boolean } | undefined;
  config?: { connectionConfig?: { noBackslashEscapes?: boolean } };
}

/**
 * How the server reads a backslash in a string. A connection knows it from
 * the status the server sends with every reply (`NO_BACKSLASH_ESCAPES`); a
 * pool only knows what its configuration says. Undefined when neither does,
 * and the check then takes the server default.
 */
function backslashEscapes(target: unknown): boolean | undefined {
  const source = target as SqlModeSource | null | undefined;
  try {
    const mode = source?._sqlMode?.();
    if (mode) return mode.noBackslashEscapes !== true;
  } catch {
    // An internal of the driver that is no longer there: fall through.
  }
  return source?.config?.connectionConfig?.noBackslashEscapes === true ? false : undefined;
}

/**
 * Hands a block to the caller. With a callback, the error goes to it and
 * the caller gets an emitter that ends, because the pool releases the
 * connection on `end`. Without one the error is thrown: the pool passes a
 * command object and catches, and the promise API always has a callback.
 */
function refuse(error: Error, args: unknown[]): unknown {
  const callback = args[args.length - 1];
  if (typeof callback !== 'function') throw error;
  const command = new EventEmitter();
  process.nextTick(() => {
    (callback as (error: Error) => void)(error);
    command.emit('end');
  });
  return command;
}

/**
 * Wraps `query`, `execute` or `prepare` so the SQL is checked before it is
 * sent. A statement is prepared before its values are known.
 */
export function wrapSend(original: AnyMethod, method: string): AnyMethod {
  return standIn(function send(this: unknown, ...args: unknown[]) {
    const text = textOf(args[0]);
    if (text === undefined) return original.apply(this, args);
    const options = { dialect: 'mysql', backslashEscapes: backslashEscapes(this) } as const;
    const values = method === 'prepare' ? undefined : callValues(args);
    const blocked = checkSqlOn(this, text, options, values);
    return blocked ? refuse(blocked, args) : original.apply(this, args);
  }, original);
}
