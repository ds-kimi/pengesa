import { state } from '../../../runtime/runtime.ts';
import { watchConnection } from '../../../tenant/setting/watch.ts';
import { type AnyMethod, mark } from '../../patched.ts';

// Postgres reads a backslash in a plain string in one of two ways, and which
// one is a server setting (`standard_conforming_strings`). The server reports
// it on every connection at startup and again whenever it changes, so the
// check can read a query the way the server will, instead of both ways.

const SETTING: unique symbol = Symbol.for('pengesa.pg.backslash') as never;
const SEEN = 'node.pg.backslash';

interface Watched {
  [SETTING]?: boolean | undefined;
  connection?: { on?: (event: string, listener: (message: unknown) => void) => unknown };
}

interface ParameterStatus {
  parameterName?: unknown;
  parameterValue?: unknown;
}

/** The settings reported so far by every connection of the process. */
function seen(): Set<boolean> {
  const slots = state().slots;
  let values = slots.get(SEEN) as Set<boolean> | undefined;
  if (!values) {
    values = new Set();
    slots.set(SEEN, values);
  }
  return values;
}

/**
 * Starts listening to what the server reports on the connection of `client`.
 * It has to happen before the client connects; later, the startup report is
 * gone and the setting stays unknown for that client.
 */
export function watchSettings(client: unknown): void {
  const watched = client as Watched | null | undefined;
  if (!watched || SETTING in watched || typeof watched.connection?.on !== 'function') return;
  watched[SETTING] = undefined;
  watched.connection.on('parameterStatus', (message) => {
    const { parameterName, parameterValue } = (message ?? {}) as ParameterStatus;
    if (parameterName !== 'standard_conforming_strings') return;
    const escapes = parameterValue === 'off';
    watched[SETTING] = escapes;
    seen().add(escapes);
  });
}

/**
 * How the server behind `target` reads a backslash in a plain string: the
 * setting of that client when it is known, else the one setting every
 * connection of the process agreed on, else undefined (a pool query, or
 * connections that disagree).
 */
export function backslashEscapes(target: unknown): boolean | undefined {
  const own = (target as Watched | null | undefined)?.[SETTING];
  if (own !== undefined) return own;
  const values = seen();
  return values.size === 1 ? values.has(true) : undefined;
}

/** Wraps a client's `connect` so the server settings are heard from the start. */
export function wrapClientConnect(original: AnyMethod): AnyMethod {
  return mark(function connect(this: unknown, ...args: unknown[]) {
    watchSettings(this);
    watchConnection(this);
    return original.apply(this, args);
  });
}
