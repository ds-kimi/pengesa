import { currentContext } from '../../context/context.ts';
import { guardJob } from '../guard-job.ts';
import { shapedAs } from '../run/shape.ts';
import { untrusted } from '../untrusted.ts';
import { tellOutput } from './output.ts';

/** The names in that state, in the versions of the SDK up to 1.32 and 2.6. */
const OF_CALL: ReadonlySet<string> = new Set([
  ...['signal', 'sessionId', '_meta', 'sendNotification', 'sendRequest', 'authInfo', 'requestId'],
  ...['requestInfo', 'taskId', 'taskStore', 'taskRequestedTtl', 'closeSSEStream'],
  ...['closeStandaloneSSEStream', 'mcpReq', 'http', 'task'],
]);

interface CallState {
  signal?: unknown;
  mcpReq?: { signal?: unknown };
}

/**
 * True for what the MCP SDK gives a tool without arguments in their place: its
 * own state for the call, which version 2 keeps a level down. No client can
 * send a signal, but a loop written by hand can put its own beside what the
 * model sent: with any other name in it, it is read like all arguments.
 */
function isCallState(value: unknown): boolean {
  const state = value as CallState | null | undefined;
  if (!((state?.signal ?? state?.mcpReq?.signal) instanceof AbortSignal)) return false;
  return Object.keys(state as object).every((key) => OF_CALL.has(key));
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
    // A queue started by a request works for anybody. A tool works for who asks the model.
    const context = currentContext();
    if (context?.startedBy) Object.assign(context, context.startedBy);
    if (!isCallState(args[0])) mark(args[0]);
    return handler.apply(this, args);
  }
  return guardJob(name, shapedAs(guardedTool, handler));
}
