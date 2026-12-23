import { currentContext } from '../../context/context.ts';
import { guardJob } from '../guard-job.ts';
import { shapedAs } from '../run/shape.ts';
import { untrusted } from '../untrusted.ts';
import { tellOutput } from './output.ts';

interface CallState {
  signal?: unknown;
  mcpReq?: { signal?: unknown };
}

/**
 * True for what the MCP SDK gives a tool without arguments in their place: its
 * own state for the call, which version 2 keeps a level down. No client can
 * send a signal, so no argument is skipped this way.
 */
function isCallState(value: unknown): boolean {
  const state = value as CallState | null | undefined;
  return (state?.signal ?? state?.mcpReq?.signal) instanceof AbortSignal;
}

/** Marks what the model sent. The context of the job is new, so nothing else is marked in it yet. */
function mark(args: unknown): void {
  untrusted(args);
  const context = currentContext();
  if (context?.stored) context.given = new Set([...context.stored.values()].map((v) => v.value));
}

/**
 * Runs a tool of an MCP server or of an AI app with its first argument, what
 * the model sent, checked at every dangerous call like the values of a request.
 *
 * ```ts
 * server.registerTool('get_diff', { inputSchema }, guardTool('get_diff', async ({ branch }) => ...));
 * ```
 *
 * It is `guardJob()` with `untrusted()` on that argument: a finding is reported
 * with method `JOB` and the tool's name as its path, and a call made while a
 * request is served also checks the values of that request. A file or folder
 * the model names whole, `/home/ann/app`, is left alone. Do not wrap a tool
 * made to run any command or any query: each use of it would be reported.
 * Returns a function with the handler's own signature.
 */
export function guardTool<A extends unknown[], R>(
  name: string,
  handler: (...args: A) => R,
): (...args: A) => R {
  tellOutput();
  function guardedTool(this: unknown, ...args: A): R {
    // Again: a tool is often declared before `install()` runs.
    tellOutput();
    if (!isCallState(args[0])) mark(args[0]);
    return handler.apply(this, args);
  }
  return guardJob(name, shapedAs(guardedTool, handler));
}
