import { EventEmitter } from 'node:events';
import type { QueryValues } from '@pengesa/core';
import { callValues } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSqlOn } from '../classes.ts';
import { filledText, sendKept } from './filled.ts';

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
 * The values the driver binds. A statement is prepared before they are known.
 * Given twice, `query` takes those beside the object, `execute` those in it.
 */
function valuesOf(method: string, args: unknown[]): QueryValues {
  if (method === 'prepare') return undefined;
  const [first] = args as [{ values?: unknown }];
  return callValues(method === 'execute' && first.values ? [first] : args);
}

/** Wraps `query`, `execute` or `prepare` so the SQL is checked before it is sent. */
export function wrapSend(original: AnyMethod, method: string): AnyMethod {
  return standIn(function send(this: unknown, ...args: unknown[]) {
    const text = textOf(args[0]);
    if (text === undefined) return sendKept(original, method, this, args);
    const values = valuesOf(method, args);
    // Only `query` fills the values in here; `execute` sends them apart.
    const named = (args[0] as { namedPlaceholders?: unknown }).namedPlaceholders;
    const sent = method === 'query' ? filledText(this, text, values, named) : undefined;
    const options = { dialect: 'mysql', backslashEscapes: backslashEscapes(this), sent } as const;
    const blocked = checkSqlOn(this, text, options, values);
    return blocked ? refuse(blocked, args) : sendKept(original, method, this, args);
  }, original);
}
