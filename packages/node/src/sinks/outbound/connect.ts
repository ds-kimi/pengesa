import net from 'node:net';
import { currentContext } from '../../context/context.ts';
import { detectOutbound } from '../../detectors/calls/outbound.ts';
import { markSeen } from '../../runtime/hooks.ts';
import { refusedUser } from '../../user/deny.ts';
import { type AnyMethod, isPatched, standIn } from '../patched.ts';
import { checkAllowedHost } from './allowed.ts';
import { checkOutbound } from './check.ts';
import { checkedLookup, type Lookup } from './dns/lookup.ts';
import { noteDialled } from './reuse/dialled.ts';
import { steeredBy } from './steered.ts';

const HOOK = 'net.connect';

interface ConnectOptions {
  host?: unknown;
  port?: unknown;
  path?: unknown;
  lookup?: Lookup;
}

/**
 * The options of a `socket.connect()` call in any of its forms: an options
 * object, `(port, host)`, or the array `net.connect` has already normalised.
 * Undefined for a pipe or a Unix socket, which lead nowhere on the network.
 */
function optionsOf(args: unknown[]): ConnectOptions | undefined {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (typeof first === 'object' && first !== null) {
    return (first as ConnectOptions).path ? undefined : (first as ConnectOptions);
  }
  // As Node tells a port from the path of a pipe: `'0x50'` is port 80.
  if (typeof first !== 'number' && !(Number(first) >= 0)) return undefined;
  return { port: first, host: typeof args[1] === 'string' ? args[1] : undefined };
}

/** The same call with `options` in place of the ones it came with. */
function withOptions(args: unknown[], options: ConnectOptions): unknown[] {
  if (Array.isArray(args[0])) {
    // Node recognises its normalised array by a symbol on it: keep the array.
    args[0][0] = options;
    return args;
  }
  if (typeof args[0] === 'object') return [options, ...args.slice(1)];
  return [options, ...args.filter((arg) => typeof arg === 'function')];
}

/** A failed connect is reported on the socket, never thrown. */
function failLater(socket: net.Socket, error: Error): net.Socket {
  process.nextTick(() => socket.destroy(error));
  return socket;
}

function wrapConnect(original: AnyMethod): AnyMethod {
  return function connect(this: net.Socket, ...args: unknown[]) {
    const context = currentContext();
    const options = optionsOf(args);
    // Counted here because most connections stop here: a hook is reported
    // active for the calls that passed through it, checked or not.
    markSeen(HOOK);
    if (!options) return original.apply(this, args);
    // Node dials this machine for an empty name too.
    const host = (typeof options.host === 'string' && options.host) || 'localhost';
    const port = Number(options.port) || undefined;
    noteDialled(this, host, port);
    const denied =
      (context && refusedUser(context)) ??
      checkAllowedHost(context, host, port) ??
      detectOutbound(context, host, port);
    if (denied) return failLater(this, denied);
    if (!context) return original.apply(this, args);
    if (!net.isIP(host)) {
      // Resolution is left alone unless the request chose the host.
      if (!steeredBy(context, host, port)) return original.apply(this, args);
      const lookup = checkedLookup(options.lookup, context, { host, port });
      return original.apply(this, withOptions(args, { ...options, lookup }));
    }
    const blocked = checkOutbound(context, { host, address: host, port });
    return blocked ? failLater(this, blocked) : original.apply(this, args);
  };
}

/** Puts the check in front of every TCP connection the process opens. */
export function hookSocketConnect(): void {
  const proto = net.Socket.prototype as unknown as { connect: AnyMethod };
  if (!isPatched(proto.connect)) proto.connect = standIn(wrapConnect(proto.connect), proto.connect);
}
