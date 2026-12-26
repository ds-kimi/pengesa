import {
  blockedError,
  checkSetting,
  type QueryValues,
  type Ran,
  run,
  type Statement,
} from '@pengesa/core';
import { currentContext } from '../../context/context.ts';
import { getRuntime, type Runtime } from '../../runtime/runtime.ts';
import type { AnyMethod } from '../../sinks/patched.ts';
import { checkProtection, noteText } from '../protection/tell/check.ts';
import { tenantOf } from '../set-tenant.ts';
import { reportTenant } from '../sql.ts';
import { follow } from './follow.ts';
import { readText } from './texts.ts';
import { noteSent, settle, type Track, trackOf } from './track.ts';

/** A query about to be sent on a connection; no `sql` when it cannot be read. */
export interface ConnectionQuery {
  sql: string | undefined;
  values: QueryValues;
  backslashEscapes: boolean | undefined;
  hook: string;
}

export interface Watched {
  /** The error to raise instead of sending the query. */
  refused?: Error;
  /** Sends it, and follows what the server answers. */
  send(original: AnyMethod, client: unknown, args: unknown[]): unknown;
}

const UNREAD: readonly Statement[] = [{ lexemes: [], changes: [{ kind: 'lost' }] }];

function check(
  runtime: Runtime,
  client: object,
  track: Track,
  statements: readonly Statement[],
  { during }: Ran,
  hook: string,
): Error | undefined {
  const config = runtime.config.tenant;
  const context = currentContext();
  const tenant = context && tenantOf(context);
  if (!context || !config || tenant === undefined || runtime.config.mode === 'off')
    return undefined;
  // The server refuses all but the end of a transaction that failed.
  if (track.expected.tx?.failed && !statements.some(({ changes }) => changes.length))
    return undefined;
  const { tables, ignore } = config;
  const { setting, lapse } = track;
  const held = checkSetting(statements, during, { setting, tenant, tables, ignore, lapse });
  const open = checkProtection(client, statements, config);
  const problem = held?.sure ? held : (open ?? held);
  const refused = problem && reportTenant(runtime, context, hook, problem, tenant);
  return refused && blockedError(refused.ruleId, refused.reason);
}

function sender(track: Track, statements: readonly Statement[], ran: Ran): Watched['send'] {
  return (original, client, args) => {
    const sent = noteSent(track, statements, ran);
    track.busy = true;
    try {
      const send = (heard: unknown[]) => original.apply(client, heard);
      return follow(send, args, (outcome) => settle(track, sent, outcome));
    } catch (error) {
      settle(track, sent, 'lost');
      throw error;
    } finally {
      track.busy = false;
    }
  };
}

/**
 * With `tenant.setting`, follows what the application tells the connection of
 * `client`, and checks that a query of a request runs with its tenant there.
 * Undefined without that option, or when another hook follows this query.
 */
export function watchSetting(client: unknown, query: ConnectionQuery): Watched | undefined {
  const runtime = getRuntime();
  const setting = runtime?.config.tenant?.setting;
  if (!runtime || !setting || !client || typeof client !== 'object') return undefined;
  const track = trackOf(client, setting);
  if (track.busy) return undefined;
  const { sql, hook, ...rest } = query;
  let statements = UNREAD;
  let refused: Error | undefined;
  let ran = run(track.expected, statements);
  try {
    if (sql !== undefined) {
      const read = readText({ sql, setting, initial: track.initial, ...rest });
      const next = run(track.expected, read);
      [statements, ran] = [read, next];
      noteText(client, statements, rest.values);
    }
    refused = check(runtime, client, track, statements, ran, hook);
  } catch (error) {
    runtime.onError(error);
  }
  const send = sender(track, statements, ran);
  return refused ? { refused, send } : { send };
}

/** Starts to follow a client that is about to connect, when the setting is known to be empty. */
export function watchConnection(client: unknown): void {
  const setting = getRuntime()?.config.tenant?.setting;
  if (setting && client && typeof client === 'object') trackOf(client, setting, true);
}
