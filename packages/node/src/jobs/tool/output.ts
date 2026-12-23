import { isatty } from 'node:tty';
import { getRuntime, state } from '../../runtime/runtime.ts';

const TOLD = 'node.jobs.toolOutput';

const ON_STDOUT =
  '[pengesa] guardTool: pengesa writes on stdout. If this is an MCP server on stdin and stdout, ' +
  'that breaks its protocol: call install(config, { log: console.error, ' +
  'sinks: [stdoutSink(console.error)] }).\n';

/**
 * Says once per process, on stderr, that pengesa writes where an MCP server on
 * stdin and stdout talks to its client. Whether this is one cannot be known: a
 * terminal at stdin only says that it is not.
 */
export function tellOutput(): void {
  try {
    if (!getRuntime()?.writesStdout || isatty(0)) return;
    const { slots } = state();
    if (slots.has(TOLD)) return;
    slots.set(TOLD, true);
    process.stderr.write(ON_STDOUT);
  } catch (error) {
    getRuntime()?.onError(error);
  }
}
